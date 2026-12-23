package br.com.lksystem.runqa.features.schedule.service;

import br.com.lksystem.runqa.common.security.JwtService;
import br.com.lksystem.runqa.features.agentapi.entity.AgentApiEntity;
import br.com.lksystem.runqa.features.agentapi.repository.AgentApiRepository;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteResponseDto;
import br.com.lksystem.runqa.features.dbconnection.service.DbConnectionService;
import br.com.lksystem.runqa.features.execution.entity.WorkflowExecutionEntity;
import br.com.lksystem.runqa.features.execution.enums.ExecutionStatus;
import br.com.lksystem.runqa.features.execution.repository.WorkflowExecutionRepository;
import br.com.lksystem.runqa.features.tibcotemplate.entity.TibcoTemplateEntity;
import br.com.lksystem.runqa.features.tibcotemplate.repository.TibcoTemplateRepository;
import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.repository.UserRepository;
import br.com.lksystem.runqa.features.workflow.dto.HttpProxyRequestDto;
import br.com.lksystem.runqa.features.workflow.dto.HttpProxyResponseDto;
import br.com.lksystem.runqa.features.workflow.entity.WorkflowEntity;
import br.com.lksystem.runqa.features.workflow.repository.WorkflowRepository;
import br.com.lksystem.runqa.features.workflow.service.HttpProxyService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class WorkflowOrchestratorService {

    private static final Pattern VAR_EXPR_PATTERN = Pattern.compile(
            "\\{\\{\\s*([A-Za-z_][A-Za-z0-9_]*(?:\\[\\d+\\])?(?:\\.[A-Za-z0-9_]+)*)\\s*\\}\\}"
    );
    private static final Pattern INDEX_EXPR_PATTERN = Pattern.compile(
            "^([A-Za-z_][A-Za-z0-9_]*)\\[(\\d+)\\](?:\\.([A-Za-z0-9_]+))?$"
    );
    private static final Pattern GHA_OUT_PATTERN = Pattern.compile("^::set-output\\s+name=([A-Za-z_][A-Za-z0-9_]*)::(.*)$");
    private static final Pattern PREFIX_OUT_PATTERN = Pattern.compile("^RUN_QA_OUTPUT_([A-Za-z_][A-Za-z0-9_]*)=(.*)$");

    private final WorkflowRepository workflowRepository;
    private final AgentApiRepository agentApiRepository;
    private final TibcoTemplateRepository tibcoTemplateRepository;
    private final WorkflowExecutionRepository executionRepository;
    private final DbConnectionService dbConnectionService;
    private final HttpProxyService httpProxyService;
    private final UserRepository userRepository;
    private final JwtService jwtService;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public WorkflowOrchestratorService(
            WorkflowRepository workflowRepository,
            AgentApiRepository agentApiRepository,
            TibcoTemplateRepository tibcoTemplateRepository,
            WorkflowExecutionRepository executionRepository,
            DbConnectionService dbConnectionService,
            HttpProxyService httpProxyService,
            UserRepository userRepository,
            JwtService jwtService,
            ObjectMapper objectMapper
    ) {
        this.workflowRepository = workflowRepository;
        this.agentApiRepository = agentApiRepository;
        this.tibcoTemplateRepository = tibcoTemplateRepository;
        this.executionRepository = executionRepository;
        this.dbConnectionService = dbConnectionService;
        this.httpProxyService = httpProxyService;
        this.userRepository = userRepository;
        this.jwtService = jwtService;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
    }

    public record OrchestrationResult(UUID executionId, ExecutionStatus status, String errorMessage) {}

    private record GraphResult(boolean ok, String error, Map<String, String> outputs, String breakLoopId) {}

    private record LogConfig(String logPath, String logMode) {}

    private static final class RunContext {
        final String dbSessionKey = "sched-" + UUID.randomUUID();
        final UUID overrideAgentId;
        final String agentJwt;
        final StringBuilder console = new StringBuilder();
        boolean usedDbSession = false;

        RunContext(UUID overrideAgentId, String agentJwt) {
            this.overrideAgentId = overrideAgentId;
            this.agentJwt = agentJwt;
        }
    }

    public OrchestrationResult executeWorkflow(
            UUID workflowId,
            UUID overrideAgentId,
            Map<String, String> inputOverrides,
            String triggeredBy
    ) {
        WorkflowEntity workflow = workflowRepository.findById(workflowId)
                .orElseThrow(() -> new IllegalArgumentException("Workflow não encontrado: " + workflowId));

        long startedMs = System.currentTimeMillis();
        WorkflowExecutionEntity execEntity = WorkflowExecutionEntity.builder()
                .workflowId(workflow.getId())
                .workflowName(workflow.getName())
                .executedBy(triggeredBy != null && !triggeredBy.isBlank() ? triggeredBy : "AGENDAMENTO")
                .status(ExecutionStatus.RUNNING)
                .startedAt(LocalDateTime.now())
                .build();
        execEntity = executionRepository.save(execEntity);

        String agentJwt = generateServiceJwt();
        RunContext ctx = new RunContext(overrideAgentId, agentJwt);
        ctx.console.append("[Orquestrador] Iniciando workflow \"").append(workflow.getName()).append("\"");
        if (overrideAgentId != null) {
            agentApiRepository.findById(overrideAgentId).ifPresent(a ->
                    ctx.console.append(" (Agente alvo: ").append(a.getName()).append(")")
            );
        }
        ctx.console.append("\n");

        ExecutionStatus finalStatus = ExecutionStatus.SUCCEEDED;
        String finalError = null;

        try {
            JsonNode graph = parseGraph(workflow.getNodesJson());
            GraphResult res = executeGraph(
                    toList(graph.path("nodes")),
                    toList(graph.path("edges")),
                    toList(graph.path("variables")),
                    inputOverrides != null ? inputOverrides : Map.of(),
                    0,
                    null,
                    ctx
            );
            if (!res.ok()) {
                finalStatus = ExecutionStatus.FAILED;
                finalError = res.error();
            }
        } catch (Exception ex) {
            finalStatus = ExecutionStatus.FAILED;
            finalError = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
            ctx.console.append("\n[ERRO • Orquestrador] ").append(finalError).append("\n");
        } finally {
            if (ctx.usedDbSession) {
                try {
                    int closed = dbConnectionService.closeSession(ctx.dbSessionKey);
                    if (closed > 0) {
                        ctx.console.append("\n[Banco de Dados] ").append(closed)
                                .append(" sessão(ões) encerrada(s) ao finalizar execução.\n");
                    }
                } catch (Exception ignored) {
                }
            }
            execEntity.setStatus(finalStatus);
            execEntity.setConsoleOutput(ctx.console.toString());
            execEntity.setErrorMessage(finalError);
            execEntity.setFinishedAt(LocalDateTime.now());
            execEntity.setDurationMs(System.currentTimeMillis() - startedMs);
            executionRepository.save(execEntity);
        }

        return new OrchestrationResult(execEntity.getId(), finalStatus, finalError);
    }

    private String generateServiceJwt() {
        List<UserEntity> users = userRepository.findAll();
        UserEntity chosen = users.stream()
                .filter(u -> Boolean.TRUE.equals(u.getActive()) && u.getRole() != null && "ADMIN".equalsIgnoreCase(u.getRole().name()))
                .findFirst()
                .orElse(users.isEmpty() ? null : users.get(0));
        if (chosen == null) {
            return "";
        }
        return jwtService.generate(chosen);
    }

    private JsonNode parseGraph(String rawJson) throws Exception {
        if (rawJson == null || rawJson.isBlank()) {
            return objectMapper.createObjectNode();
        }
        JsonNode root = objectMapper.readTree(rawJson);
        if (root.isArray()) {
            var obj = objectMapper.createObjectNode();
            obj.set("nodes", root);
            var edgesArr = objectMapper.createArrayNode();
            for (int i = 0; i < root.size() - 1; i++) {
                var e = objectMapper.createObjectNode();
                e.put("id", "edge-" + i);
                e.put("source", root.get(i).path("id").asText(""));
                e.put("target", root.get(i + 1).path("id").asText(""));
                e.put("sourceHandle", "default");
                edgesArr.add(e);
            }
            obj.set("edges", edgesArr);
            obj.set("variables", objectMapper.createArrayNode());
            return obj;
        }
        return root;
    }

    private List<JsonNode> toList(JsonNode arrayNode) {
        List<JsonNode> out = new ArrayList<>();
        if (arrayNode != null && arrayNode.isArray()) {
            for (JsonNode n : arrayNode) {
                out.add(n);
            }
        }
        return out;
    }

    private List<JsonNode> topologicalOrder(List<JsonNode> nodes, List<JsonNode> edges) {
        Map<String, Integer> inDeg = new LinkedHashMap<>();
        Map<String, List<String>> adj = new HashMap<>();
        Map<String, JsonNode> byId = new LinkedHashMap<>();
        for (JsonNode n : nodes) {
            String id = n.path("id").asText("");
            byId.put(id, n);
            inDeg.put(id, 0);
            adj.put(id, new ArrayList<>());
        }
        for (JsonNode e : edges) {
            String s = e.path("source").asText("");
            String t = e.path("target").asText("");
            if (inDeg.containsKey(s) && inDeg.containsKey(t)) {
                adj.get(s).add(t);
                inDeg.put(t, inDeg.get(t) + 1);
            }
        }
        Queue<String> q = new ArrayDeque<>();
        for (Map.Entry<String, Integer> en : inDeg.entrySet()) {
            if (en.getValue() == 0) q.add(en.getKey());
        }
        List<String> order = new ArrayList<>();
        while (!q.isEmpty()) {
            String cur = q.poll();
            order.add(cur);
            for (String nxt : adj.getOrDefault(cur, List.of())) {
                int d = inDeg.get(nxt) - 1;
                inDeg.put(nxt, d);
                if (d == 0) q.add(nxt);
            }
        }
        for (String id : byId.keySet()) {
            if (!order.contains(id)) order.add(id);
        }
        List<JsonNode> result = new ArrayList<>();
        for (String id : order) {
            if (byId.containsKey(id)) result.add(byId.get(id));
        }
        return result;
    }

    private Set<String> collectReachable(List<String> startIds, List<JsonNode> edges) {
        Set<String> seen = new LinkedHashSet<>();
        Queue<String> q = new ArrayDeque<>(startIds);
        while (!q.isEmpty()) {
            String cur = q.poll();
            if (!seen.add(cur)) continue;
            for (JsonNode e : edges) {
                if (cur.equals(e.path("source").asText(""))) {
                    String tgt = e.path("target").asText("");
                    if (!seen.contains(tgt)) q.add(tgt);
                }
            }
        }
        return seen;
    }

    private GraphResult executeGraph(
            List<JsonNode> nodes,
            List<JsonNode> edges,
            List<JsonNode> variables,
            Map<String, String> inputOverrides,
            int depth,
            Map<String, String> sharedRuntimeVars,
            RunContext ctx
    ) throws Exception {
        List<JsonNode> ordered = topologicalOrder(nodes, edges);
        boolean hasBranching = nodes.stream().anyMatch(n -> {
            String k = n.path("kind").asText("");
            return "if".equals(k) || "try_catch".equals(k) || "loop".equals(k);
        });

        Map<String, Integer> incomingCount = new HashMap<>();
        for (JsonNode n : nodes) incomingCount.put(n.path("id").asText(""), 0);
        for (JsonNode e : edges) {
            String t = e.path("target").asText("");
            if (incomingCount.containsKey(t)) incomingCount.put(t, incomingCount.get(t) + 1);
        }

        Set<String> activeIds = new HashSet<>();
        for (JsonNode n : nodes) {
            String id = n.path("id").asText("");
            if (!hasBranching || incomingCount.getOrDefault(id, 0) == 0) {
                activeIds.add(id);
            }
        }

        Map<String, LogConfig> incomingLogByNode = new HashMap<>();
        Map<String, JsonNode> tryOwnerByNode = new HashMap<>();
        Map<String, String> runtimeVars = sharedRuntimeVars != null ? sharedRuntimeVars : new LinkedHashMap<>();
        Set<String> writableVars = new HashSet<>();

        for (JsonNode v : variables) {
            String name = v.path("name").asText("").trim();
            if (name.isEmpty()) continue;
            String scope = v.path("scope").asText("internal");
            String defVal = v.path("defaultValue").asText("");
            if (sharedRuntimeVars == null) {
                if ("input".equals(scope)) {
                    runtimeVars.put(name, inputOverrides.containsKey(name) ? inputOverrides.get(name) : defVal);
                } else if ("internal".equals(scope)) {
                    runtimeVars.put(name, defVal);
                }
            }
            if ("internal".equals(scope) || "output".equals(scope)) {
                writableVars.add(name);
            }
        }

        if (sharedRuntimeVars == null && !runtimeVars.isEmpty()) {
            ctx.console.append(depth == 0 ? "[Variáveis Iniciais] " : "[Subfluxo Nível " + depth + " • Variáveis] ");
            List<String> parts = new ArrayList<>();
            for (Map.Entry<String, String> en : runtimeVars.entrySet()) {
                String val = en.getValue() == null ? "" : en.getValue();
                parts.add(en.getKey() + "=" + (val.length() > 80 ? val.substring(0, 80) + "..." : val));
            }
            ctx.console.append(String.join(", ", parts)).append("\n");
        }

        String graphFailedError = null;
        Set<String> visited = new HashSet<>();

        while (true) {
            JsonNode node = null;
            for (JsonNode candidate : ordered) {
                String cid = candidate.path("id").asText("");
                if (activeIds.contains(cid) && !visited.contains(cid)) {
                    node = candidate;
                    break;
                }
            }
            if (node == null) break;

            String nodeId = node.path("id").asText("");
            String kind = node.path("kind").asText("");
            String label = node.path("label").asText(kind);
            visited.add(nodeId);

            if (node.path("disabled").asBoolean(false)) {
                ctx.console.append("\n[Comentado • ").append(label).append("] Nó desativado — pulando.\n");
                activateOutgoing(nodeId, null, edges, activeIds);
                continue;
            }

            try {
                switch (kind) {
                    case "step" -> {
                        ctx.console.append("\n--- [Step] ").append(label).append(" ---\n");
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "delay" -> {
                        String unit = node.path("unit").asText("seconds");
                        double dur = Math.max(0, node.path("duration").asDouble(0));
                        long ms = "milliseconds".equals(unit) ? Math.round(dur) : Math.round(dur * 1000.0);
                        ctx.console.append("\n[Delay • ").append(label).append("] Aguardando ")
                                .append(dur).append(" ").append("milliseconds".equals(unit) ? "ms" : "segundo(s)").append("...\n");
                        if (ms > 0) Thread.sleep(ms);
                        ctx.console.append("→ Espera concluída (").append(ms).append("ms).\n");
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "break" -> {
                        String targetLoopId = node.path("targetLoopId").asText("");
                        ctx.console.append("\n[Break • ").append(label).append("] Interrompendo loop...\n");
                        return new GraphResult(true, null, runtimeVars, targetLoopId.isBlank() ? "__INNERMOST__" : targetLoopId);
                    }
                    case "loop" -> {
                        String loopLabel = node.path("loopName").asText("").isBlank() ? label : node.path("loopName").asText("");
                        List<String> bodyStarts = outgoingTargets(nodeId, "loop_body", edges);
                        List<String> afterStarts = outgoingTargets(nodeId, "default", edges);
                        Set<String> afterScope = collectReachable(afterStarts, edges);
                        Set<String> rawBody = collectReachable(bodyStarts, edges);
                        Set<String> bodyIds = new HashSet<>();
                        for (String nid : rawBody) {
                            if (!afterScope.contains(nid) && !nid.equals(nodeId)) {
                                bodyIds.add(nid);
                                visited.add(nid);
                            }
                        }
                        List<JsonNode> bodyNodes = nodes.stream().filter(n -> bodyIds.contains(n.path("id").asText(""))).toList();
                        List<JsonNode> bodyEdges = edges.stream()
                                .filter(e -> bodyIds.contains(e.path("source").asText("")) && bodyIds.contains(e.path("target").asText("")))
                                .toList();

                        String mode = node.path("loopMode").asText("table");
                        String sourceVar = node.path("sourceVariableName").asText("").trim();
                        String itemVar = node.path("itemVariableName").asText("row").trim();
                        if (itemVar.isEmpty()) itemVar = "row";

                        List<Map<String, String>> iterations = buildLoopIterations(mode, sourceVar, itemVar, node.path("timesCount").asInt(0), runtimeVars);
                        ctx.console.append("\n=== [Loop • ").append(loopLabel).append("] Iniciando (")
                                .append(iterations.size()).append(" iteração(ões), modo=").append(mode).append(") ===\n");

                        String outerBreakId = null;
                        for (int i = 0; i < iterations.size(); i++) {
                            runtimeVars.putAll(iterations.get(i));
                            ctx.console.append("→ [Loop • ").append(loopLabel).append("] Iteração ")
                                    .append(i + 1).append("/").append(iterations.size()).append("\n");
                            if (!bodyNodes.isEmpty()) {
                                GraphResult bodyRes = executeGraph(bodyNodes, bodyEdges, variables, Map.of(), depth, runtimeVars, ctx);
                                if (!bodyRes.ok()) {
                                    throw new RuntimeException(bodyRes.error() != null ? bodyRes.error() : "Erro no Loop " + loopLabel);
                                }
                                if (bodyRes.breakLoopId() != null) {
                                    if ("__INNERMOST__".equals(bodyRes.breakLoopId()) || nodeId.equals(bodyRes.breakLoopId())) {
                                        ctx.console.append("=== [Loop • ").append(loopLabel).append("] Interrompido via Break na iteração ").append(i + 1).append(" ===\n");
                                        break;
                                    } else {
                                        outerBreakId = bodyRes.breakLoopId();
                                        break;
                                    }
                                }
                            }
                        }
                        if (outerBreakId != null) {
                            return new GraphResult(true, null, runtimeVars, outerBreakId);
                        }
                        ctx.console.append("=== [Loop • ").append(loopLabel).append("] Concluído ===\n");
                        activateOutgoing(nodeId, "default", edges, activeIds);
                    }
                    case "try_catch" -> {
                        List<String> tryStarts = outgoingTargets(nodeId, "true", edges);
                        List<String> catchStarts = outgoingTargets(nodeId, "false", edges);
                        Set<String> catchScope = collectReachable(catchStarts, edges);
                        Set<String> tryScope = collectReachable(tryStarts, edges);
                        for (String nid : tryScope) {
                            if (!catchScope.contains(nid)) {
                                tryOwnerByNode.put(nid, node);
                            }
                        }
                        ctx.console.append("\n[Try / Catch • ").append(label).append("] Iniciando bloco Try...\n");
                        activateOutgoing(nodeId, "true", edges, activeIds);
                    }
                    case "if" -> {
                        boolean passed = evaluateRules(node, runtimeVars, nodes, ctx, "[IF • " + label + "]");
                        ctx.console.append("→ Resultado IF: ").append(passed ? "VERDADEIRO (Sim)" : "FALSO (Não)").append("\n");
                        activateOutgoing(nodeId, passed ? "true" : "false", edges, activeIds);
                    }
                    case "assert" -> {
                        boolean passed = evaluateRules(node, runtimeVars, nodes, ctx, "[Assert • " + label + "]");
                        String outVar = node.path("outputVariableName").asText("").trim();
                        if (!outVar.isEmpty()) {
                            runtimeVars.put(outVar, passed ? "PASS" : "FAIL");
                        }
                        if (!passed) {
                            String customFail = node.path("failureMessage").asText("").trim();
                            String failMsg = !customFail.isEmpty()
                                    ? substituteVariables(customFail, runtimeVars)
                                    : "Assert \"" + label + "\" falhou.";
                            ctx.console.append("→ [ASSERT FAILED] ").append(failMsg).append("\n");
                            if (node.path("stopOnFail").asBoolean(true)) {
                                throw new RuntimeException(failMsg);
                            }
                        } else {
                            ctx.console.append("→ [ASSERT PASSED] ").append(label).append("\n");
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "subflow" -> {
                        if (depth >= 10) throw new RuntimeException("Limite máximo de subfluxos (10) atingido.");
                        UUID targetWfId = parseUuid(node.path("targetWorkflowId").asText(""));
                        WorkflowEntity subWf = workflowRepository.findById(targetWfId)
                                .orElseThrow(() -> new RuntimeException("Subfluxo não encontrado: " + targetWfId));
                        JsonNode subGraph = parseGraph(subWf.getNodesJson());
                        List<JsonNode> subVars = toList(subGraph.path("variables"));
                        Map<String, String> subInputs = new LinkedHashMap<>();
                        JsonNode inputValuesNode = node.path("inputValues");
                        for (JsonNode iv : subVars) {
                            if ("input".equals(iv.path("scope").asText(""))) {
                                String vn = iv.path("name").asText("").trim();
                                String rawPassed = inputValuesNode.path(vn).asText("");
                                subInputs.put(vn, !rawPassed.isEmpty() ? substituteVariables(rawPassed, runtimeVars) : iv.path("defaultValue").asText(""));
                            }
                        }
                        ctx.console.append("\n===== [Subfluxo • ").append(label).append("] Iniciando \"").append(subWf.getName()).append("\" =====\n");
                        GraphResult subRes = executeGraph(
                                toList(subGraph.path("nodes")),
                                toList(subGraph.path("edges")),
                                subVars,
                                subInputs,
                                depth + 1,
                                null,
                                ctx
                        );
                        ctx.console.append("===== [Subfluxo • ").append(label).append("] Fim (").append(subRes.ok() ? "OK" : "FALHOU").append(") =====\n");
                        if (!subRes.ok()) throw new RuntimeException(subRes.error());
                        JsonNode mappings = node.path("outputMappings");
                        if (mappings.isObject()) {
                            var it = mappings.fields();
                            while (it.hasNext()) {
                                var entry = it.next();
                                String parentVar = entry.getValue().asText("").trim();
                                if (!parentVar.isEmpty() && subRes.outputs().containsKey(entry.getKey())) {
                                    runtimeVars.put(parentVar, subRes.outputs().get(entry.getKey()));
                                }
                            }
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "db" -> {
                        UUID connId = parseUuid(node.path("connectionId").asText(""));
                        String resolvedQuery = substituteVariables(node.path("query").asText(""), runtimeVars);
                        int timeout = node.path("timeoutSeconds").asInt(30);
                        int maxRows = node.path("maxRows").asInt(500);

                        ctx.console.append("\n[SQL • ").append(label).append("]\n→ Query:\n").append(resolvedQuery).append("\n");
                        ctx.usedDbSession = true;
                        DbQueryExecuteResponseDto res = dbConnectionService.executeQuery(
                                new DbQueryExecuteRequestDto(connId, resolvedQuery, timeout, maxRows, ctx.dbSessionKey)
                        );
                        ctx.console.append("→ ").append(res.message()).append("\n");
                        String outVar = node.path("outputVariableName").asText("").trim();
                        if (!outVar.isEmpty()) {
                            if ("SELECT".equals(res.queryType())) {
                                runtimeVars.put(outVar, objectMapper.writeValueAsString(res.rows()));
                            } else {
                                runtimeVars.put(outVar, objectMapper.writeValueAsString(List.of(Map.of("affectedRows", res.affectedRows()))));
                            }
                        }
                        String countVar = node.path("rowCountVariableName").asText("").trim();
                        if (!countVar.isEmpty()) {
                            runtimeVars.put(countVar, String.valueOf("SELECT".equals(res.queryType()) ? res.rowCount() : res.affectedRows()));
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "http" -> {
                        String method = node.path("method").asText("GET");
                        String url = substituteVariables(node.path("url").asText("").trim(), runtimeVars);
                        String body = substituteVariables(node.path("body").asText(""), runtimeVars);
                        int timeout = node.path("timeoutSeconds").asInt(30);
                        Map<String, String> headers = new LinkedHashMap<>();
                        String headersJson = node.path("headersJson").asText("").trim();
                        if (!headersJson.isEmpty()) {
                            Map<String, Object> rawH = objectMapper.readValue(substituteVariables(headersJson, runtimeVars), new TypeReference<>() {});
                            for (Map.Entry<String, Object> en : rawH.entrySet()) {
                                headers.put(en.getKey(), en.getValue() == null ? "" : String.valueOf(en.getValue()));
                            }
                        }
                        ctx.console.append("\n[HTTP • ").append(label).append("] ").append(method).append(" ").append(url).append("...\n");
                        HttpProxyResponseDto res = httpProxyService.execute(new HttpProxyRequestDto(method, url, headers, body, timeout));
                        if (!res.success()) throw new RuntimeException(res.error() != null ? res.error() : "Erro HTTP");
                        ctx.console.append("→ HTTP ").append(res.statusCode()).append(" (").append(res.durationMs()).append("ms)\n");
                        String statusVar = node.path("statusVariableName").asText("").trim();
                        if (!statusVar.isEmpty()) runtimeVars.put(statusVar, String.valueOf(res.statusCode()));
                        String respVar = node.path("responseVariableName").asText("").trim();
                        if (!respVar.isEmpty()) runtimeVars.put(respVar, res.responseBody() != null ? res.responseBody().trim() : "");
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "log" -> {
                        String logPath = substituteVariables(node.path("logPath").asText("").trim(), runtimeVars);
                        String logMode = node.path("logMode").asText("append");
                        String msg = substituteVariables(node.path("message").asText(""), runtimeVars).trim();
                        if (!msg.isEmpty()) {
                            AgentApiEntity agent = resolveAgent(node.path("selectedAgentId").asText(""), ctx);
                            callAgentJson(agent, "/api/v1/files/action", Map.of(
                                    "action", "overwrite".equals(logMode) ? "WRITE" : "APPEND",
                                    "path", logPath,
                                    "content", msg + "\n"
                            ), ctx.agentJwt, 30);
                            ctx.console.append("\n[Log • ").append(label).append("] Gravado em ").append(logPath).append(" (").append(agent.getName()).append(")\n");
                        } else {
                            ctx.console.append("[Log • ").append(label).append("] Arquivo configurado: ").append(logPath).append("\n");
                        }
                        LogConfig cfg = new LogConfig(logPath, !msg.isEmpty() ? "append" : logMode);
                        for (JsonNode e : edges) {
                            if (nodeId.equals(e.path("source").asText(""))) {
                                incomingLogByNode.put(e.path("target").asText(""), cfg);
                            }
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "file" -> {
                        AgentApiEntity agent = resolveAgent(node.path("selectedAgentId").asText(""), ctx);
                        String action = node.path("action").asText("READ");
                        String path = substituteVariables(node.path("path").asText("").trim(), runtimeVars);
                        Map<String, Object> payload = new LinkedHashMap<>();
                        payload.put("action", action);
                        payload.put("path", path);
                        String dest = substituteVariables(node.path("destinationPath").asText("").trim(), runtimeVars);
                        if (!dest.isEmpty()) payload.put("destinationPath", dest);
                        if (node.has("content") && !node.path("content").isNull()) {
                            payload.put("content", substituteVariables(node.path("content").asText(""), runtimeVars));
                        }
                        payload.put("overwrite", node.path("overwrite").asBoolean(true));

                        ctx.console.append("\n[Arquivo • ").append(label).append("] ").append(action)
                                .append(" em ").append(path).append(" (").append(agent.getName()).append(")...\n");
                        JsonNode res = callAgentJson(agent, "/api/v1/files/action", payload, ctx.agentJwt, 60);
                        ctx.console.append("→ ").append(res.path("message").asText("OK")).append("\n");
                        String outVar = node.path("outputVariableName").asText("").trim();
                        if (!outVar.isEmpty()) {
                            if ("READ".equals(action)) runtimeVars.put(outVar, res.path("content").asText(""));
                            else if ("EXISTS".equals(action)) runtimeVars.put(outVar, String.valueOf(res.path("exists").asBoolean(false)));
                            else if ("LIST_DIR".equals(action)) runtimeVars.put(outVar, objectMapper.writeValueAsString(res.path("entries")));
                            else runtimeVars.put(outVar, res.path("message").asText("OK"));
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "tibco" -> {
                        AgentApiEntity agent = resolveAgent(node.path("selectedAgentId").asText(""), ctx);
                        UUID tplId = parseUuid(node.path("templateId").asText(""));
                        TibcoTemplateEntity tpl = tibcoTemplateRepository.findById(tplId)
                                .orElseThrow(() -> new RuntimeException("Template TIBCO não encontrado: " + tplId));

                        Map<String, Object> payload = new LinkedHashMap<>();
                        payload.put("configJson", substituteVariables(tpl.getConfigJson(), runtimeVars));
                        if ("path".equals(node.path("csvSource").asText("path"))) {
                            payload.put("csvPath", substituteVariables(node.path("csvPath").asText("").trim(), runtimeVars));
                        } else {
                            payload.put("csvContent", substituteVariables(node.path("csvContent").asText(""), runtimeVars));
                        }
                        putIfNotBlank(payload, "daemon", substituteVariables(node.path("daemon").asText("").trim(), runtimeVars));
                        putIfNotBlank(payload, "network", substituteVariables(node.path("network").asText("").trim(), runtimeVars));
                        putIfNotBlank(payload, "service", substituteVariables(node.path("service").asText("").trim(), runtimeVars));
                        putIfNotBlank(payload, "tibrvLibPath", substituteVariables(node.path("tibrvLibPath").asText("").trim(), runtimeVars));
                        putIfNotBlank(payload, "baseDate", substituteVariables(node.path("baseDate").asText("").trim(), runtimeVars));
                        payload.put("delayMs", node.path("delayMs").asInt(0));
                        payload.put("fixPipeToSoh", node.path("fixPipeToSoh").asBoolean(true));
                        payload.put("dryRun", node.path("dryRun").asBoolean(false));

                        ctx.console.append("\n[TIBCO RV • ").append(label).append("] Template \"")
                                .append(tpl.getName()).append("\" em ").append(agent.getName()).append("...\n");
                        JsonNode res = callAgentJson(agent, "/api/v1/tibco/send", payload, ctx.agentJwt, 120);
                        ctx.console.append("→ ").append(res.path("message").asText("OK")).append("\n");
                        String outVar = node.path("outputVariableName").asText("").trim();
                        if (!outVar.isEmpty()) {
                            runtimeVars.put(outVar, objectMapper.writeValueAsString(Map.of(
                                    "sentCount", res.path("sentCount").asInt(0),
                                    "dryRun", res.path("dryRun").asBoolean(false),
                                    "message", res.path("message").asText("")
                            )));
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    case "script" -> {
                        LogConfig inheritedLog = incomingLogByNode.get(nodeId);
                        if (inheritedLog != null) {
                            for (JsonNode e : edges) {
                                if (nodeId.equals(e.path("source").asText(""))) {
                                    incomingLogByNode.putIfAbsent(e.path("target").asText(""), inheritedLog);
                                }
                            }
                        }
                        AgentApiEntity agent = resolveAgent(node.path("selectedAgentId").asText(""), ctx);
                        String script = substituteVariables(node.path("script").asText(""), runtimeVars);
                        String workdir = substituteVariables(node.path("workingDirectory").asText("").trim(), runtimeVars);
                        int timeout = Math.max(5, node.path("timeoutSeconds").asInt(60));
                        String shell = node.path("shell").asText("auto");

                        Map<String, Object> payload = new LinkedHashMap<>();
                        payload.put("script", script);
                        if (!workdir.isEmpty()) payload.put("workingDirectory", workdir);
                        payload.put("timeoutSeconds", timeout);
                        if (!runtimeVars.isEmpty()) payload.put("environment", runtimeVars);
                        if (!"auto".equals(shell) && !shell.isBlank()) payload.put("shell", shell);

                        ctx.console.append("\n[Script • ").append(label).append("] Executando em ").append(agent.getName()).append("...\n");
                        JsonNode accepted = callAgentJson(agent, "/api/v1/scripts/execute", payload, ctx.agentJwt, 30);
                        String execId = accepted.path("executionId").asText("");
                        JsonNode finished = pollAgentScript(agent, execId, ctx.agentJwt, timeout + 30);

                        String combined = finished.path("combinedOutput").asText("");
                        String status = finished.path("status").asText("FAILED");
                        ctx.console.append(combined.isEmpty() ? "(sem saída)\n" : combined + "\n");
                        ctx.console.append("[Finalizado] status=").append(status)
                                .append(" exitCode=").append(finished.path("exitCode").asText("-")).append("\n");

                        if (inheritedLog != null) {
                            String logBlock = "===== [RUN-QA] " + label + " (" + LocalDateTime.now() + ") =====\n"
                                    + (combined.isEmpty() ? "(sem saída)" : combined) + "\n===== [FIM] =====\n";
                            callAgentJson(agent, "/api/v1/files/action", Map.of(
                                    "action", "overwrite".equals(inheritedLog.logMode()) ? "WRITE" : "APPEND",
                                    "path", inheritedLog.logPath(),
                                    "content", logBlock
                            ), ctx.agentJwt, 30);
                        }

                        extractOutputsFromLog(combined, writableVars, runtimeVars);
                        String outVar = node.path("outputVariableName").asText("").trim();
                        if (!outVar.isEmpty()) {
                            String rawOut = finished.path("stdout").asText(combined).trim();
                            runtimeVars.put(outVar, rawOut);
                        }

                        if (!"SUCCEEDED".equals(status)) {
                            throw new RuntimeException("Script \"" + label + "\" falhou (" + status + ").");
                        }
                        activateOutgoing(nodeId, null, edges, activeIds);
                    }
                    default -> activateOutgoing(nodeId, null, edges, activeIds);
                }
            } catch (Exception nodeErr) {
                String errMsg = nodeErr.getMessage() != null ? nodeErr.getMessage() : "Erro ao executar nó " + label;
                JsonNode ownerTry = tryOwnerByNode.get(nodeId);
                if (ownerTry != null) {
                    String tryId = ownerTry.path("id").asText("");
                    ctx.console.append("\n[Try / Catch • ").append(ownerTry.path("label").asText("Try / Catch"))
                            .append("] Erro capturado em \"").append(label).append("\": ").append(errMsg)
                            .append("\n→ Desviando para Catch...\n");
                    String errVar = ownerTry.path("errorVariableName").asText("").trim();
                    if (!errVar.isEmpty()) runtimeVars.put(errVar, errMsg);
                    String failedVar = ownerTry.path("failedNodeVariableName").asText("").trim();
                    if (!failedVar.isEmpty()) runtimeVars.put(failedVar, label);
                    for (Map.Entry<String, JsonNode> en : tryOwnerByNode.entrySet()) {
                        if (tryId.equals(en.getValue().path("id").asText(""))) {
                            activeIds.remove(en.getKey());
                        }
                    }
                    if (ownerTry.path("failExecutionOnCatch").asBoolean(false)) {
                        graphFailedError = errMsg;
                    }
                    activateOutgoing(tryId, "false", edges, activeIds);
                } else {
                    ctx.console.append("\n[ERRO • ").append(label).append("] ").append(errMsg).append("\n");
                    return new GraphResult(false, errMsg, runtimeVars, null);
                }
            }
        }

        return new GraphResult(graphFailedError == null, graphFailedError, runtimeVars, null);
    }

    private void activateOutgoing(String sourceId, String handleFilter, List<JsonNode> edges, Set<String> activeIds) {
        for (JsonNode e : edges) {
            if (!sourceId.equals(e.path("source").asText(""))) continue;
            String h = e.path("sourceHandle").asText("default");
            if (h.isBlank()) h = "default";
            if (handleFilter != null && !handleFilter.equals(h)) continue;
            activeIds.add(e.path("target").asText(""));
        }
    }

    private List<String> outgoingTargets(String sourceId, String handle, List<JsonNode> edges) {
        List<String> out = new ArrayList<>();
        for (JsonNode e : edges) {
            if (!sourceId.equals(e.path("source").asText(""))) continue;
            String h = e.path("sourceHandle").asText("default");
            if (h.isBlank()) h = "default";
            if (handle.equals(h)) out.add(e.path("target").asText(""));
        }
        return out;
    }

    private AgentApiEntity resolveAgent(String nodeAgentId, RunContext ctx) {
        UUID chosenId = ctx.overrideAgentId != null ? ctx.overrideAgentId : parseUuidOrNull(nodeAgentId);
        if (chosenId != null) {
            Optional<AgentApiEntity> found = agentApiRepository.findById(chosenId);
            if (found.isPresent() && Boolean.TRUE.equals(found.get().getActive())) {
                return found.get();
            }
        }
        return agentApiRepository.findAll().stream()
                .filter(a -> Boolean.TRUE.equals(a.getActive()))
                .findFirst()
                .orElseThrow(() -> new RuntimeException("Nenhuma API Agente ativa disponível para executar o passo."));
    }

    private String resolveAgentBaseUrl(AgentApiEntity agent) {
        String raw = agent.getUrl() == null ? "" : agent.getUrl().trim().replaceAll("/+$", "");
        if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
            raw = "http://" + raw;
        }
        if (agent.getPort() != null && agent.getPort() > 0) {
            try {
                URI u = URI.create(raw);
                if (u.getPort() == -1) {
                    raw = raw + ":" + agent.getPort();
                }
            } catch (Exception ignored) {
            }
        }
        return raw;
    }

    private JsonNode callAgentJson(AgentApiEntity agent, String path, Object payload, String jwt, int timeoutSec) throws Exception {
        String url = resolveAgentBaseUrl(agent) + path;
        String jsonBody = objectMapper.writeValueAsString(payload);
        HttpRequest.Builder req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(timeoutSec))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8));
        if (jwt != null && !jwt.isBlank()) {
            req.header("Authorization", "Bearer " + jwt);
        }
        HttpResponse<String> resp = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        JsonNode body = resp.body() != null && !resp.body().isBlank() ? objectMapper.readTree(resp.body()) : objectMapper.createObjectNode();
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            String msg = body.path("message").asText("HTTP " + resp.statusCode() + " ao chamar agente " + agent.getName());
            throw new RuntimeException(msg);
        }
        return body;
    }

    private JsonNode pollAgentScript(AgentApiEntity agent, String executionId, String jwt, int maxWaitSec) throws Exception {
        String url = resolveAgentBaseUrl(agent) + "/api/v1/scripts/" + executionId;
        long deadline = System.currentTimeMillis() + maxWaitSec * 1000L;
        while (System.currentTimeMillis() < deadline) {
            HttpRequest.Builder req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(15))
                    .GET();
            if (jwt != null && !jwt.isBlank()) req.header("Authorization", "Bearer " + jwt);
            HttpResponse<String> resp = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            JsonNode body = objectMapper.readTree(resp.body());
            String status = body.path("status").asText("");
            if ("SUCCEEDED".equals(status) || "FAILED".equals(status) || "CANCELLED".equals(status) || "TIMEOUT".equals(status)) {
                return body;
            }
            Thread.sleep(700);
        }
        throw new RuntimeException("Timeout aguardando execução de script no agente " + agent.getName());
    }

    private boolean evaluateRules(JsonNode node, Map<String, String> vars, List<JsonNode> allNodes, RunContext ctx, String logPrefix) throws Exception {
        List<JsonNode> rules = toList(node.path("conditions"));
        if (rules.isEmpty() && node.has("conditionType")) {
            rules = List.of(node);
        }
        String combinator = node.path("combinator").asText("AND");
        List<Boolean> results = new ArrayList<>();
        ctx.console.append("\n").append(logPrefix).append(" Avaliando ").append(rules.size()).append(" condição(ões) (").append(combinator).append("):\n");

        for (int i = 0; i < rules.size(); i++) {
            JsonNode r = rules.get(i);
            String cond = r.path("conditionType").asText("STRING_EQUALS");
            boolean ok;
            if ("FILE_EXISTS".equals(cond) || "FILE_NOT_EXISTS".equals(cond)) {
                AgentApiEntity agent = resolveAgent(r.path("selectedAgentId").asText(""), ctx);
                String targetPath = resolveExpr(r.path("leftValue").asText(""), vars).trim();
                JsonNode fileRes = callAgentJson(agent, "/api/v1/files/action", Map.of("action", "EXISTS", "path", targetPath), ctx.agentJwt, 30);
                boolean exists = fileRes.path("exists").asBoolean(false);
                ok = "FILE_EXISTS".equals(cond) ? exists : !exists;
                ctx.console.append("  #").append(i + 1).append(" ").append(cond).append(" (\"").append(targetPath).append("\") → ").append(ok ? "PASS" : "FAIL").append("\n");
            } else {
                String left = resolveExpr(r.path("leftValue").asText(""), vars);
                String right = resolveExpr(r.path("rightValue").asText(""), vars);
                ok = compareCondition(cond, left, right);
                ctx.console.append("  #").append(i + 1).append(" Atual=\"").append(left).append("\" ").append(cond)
                        .append(" Esperado=\"").append(right).append("\" → ").append(ok ? "PASS" : "FAIL").append("\n");
            }
            results.add(ok);
        }
        if (results.isEmpty()) return true;
        return "OR".equalsIgnoreCase(combinator) ? results.stream().anyMatch(Boolean::booleanValue) : results.stream().allMatch(Boolean::booleanValue);
    }

    private boolean compareCondition(String cond, String left, String right) {
        Double lNum = tryParseDouble(left);
        Double rNum = tryParseDouble(right);
        int listLen = parseListItems(left).size();
        return switch (cond) {
            case "STRING_EQUALS" -> left.equals(right);
            case "STRING_NOT_EQUALS" -> !left.equals(right);
            case "STRING_CONTAINS" -> left.contains(right);
            case "STRING_NOT_CONTAINS" -> !left.contains(right);
            case "STRING_STARTS_WITH" -> left.startsWith(right);
            case "STRING_ENDS_WITH" -> left.endsWith(right);
            case "IS_EMPTY" -> left.trim().isEmpty();
            case "IS_NOT_EMPTY" -> !left.trim().isEmpty();
            case "INT_EQUALS" -> lNum != null && rNum != null && Double.compare(lNum, rNum) == 0;
            case "INT_NOT_EQUALS" -> lNum != null && rNum != null && Double.compare(lNum, rNum) != 0;
            case "INT_GREATER_THAN" -> lNum != null && rNum != null && lNum > rNum;
            case "INT_GREATER_OR_EQUAL" -> lNum != null && rNum != null && lNum >= rNum;
            case "INT_LESS_THAN" -> lNum != null && rNum != null && lNum < rNum;
            case "INT_LESS_OR_EQUAL" -> lNum != null && rNum != null && lNum <= rNum;
            case "LIST_LEN_EQUALS" -> rNum != null && listLen == rNum.intValue();
            case "LIST_LEN_GREATER_THAN" -> rNum != null && listLen > rNum.intValue();
            case "LIST_LEN_LESS_THAN" -> rNum != null && listLen < rNum.intValue();
            case "LIST_IS_EMPTY" -> listLen == 0;
            case "LIST_IS_NOT_EMPTY" -> listLen > 0;
            default -> false;
        };
    }

    private List<Map<String, String>> buildLoopIterations(
            String mode,
            String sourceVar,
            String itemVar,
            int timesCount,
            Map<String, String> runtimeVars
    ) throws Exception {
        List<Map<String, String>> out = new ArrayList<>();
        String raw = runtimeVars.getOrDefault(sourceVar, "");
        switch (mode) {
            case "table" -> {
                List<Map<String, String>> rows = parseTableRows(raw);
                for (int i = 0; i < rows.size(); i++) {
                    Map<String, String> row = rows.get(i);
                    Map<String, String> map = new LinkedHashMap<>();
                    map.put(itemVar, objectMapper.writeValueAsString(row));
                    map.put(itemVar + "_index", String.valueOf(i));
                    map.put(itemVar + "_number", String.valueOf(i + 1));
                    for (Map.Entry<String, String> en : row.entrySet()) {
                        map.put(itemVar + "." + en.getKey(), en.getValue());
                    }
                    out.add(map);
                }
            }
            case "list" -> {
                List<String> items = parseListItems(raw);
                for (int i = 0; i < items.size(); i++) {
                    out.add(Map.of(
                            itemVar, items.get(i),
                            itemVar + "_index", String.valueOf(i),
                            itemVar + "_number", String.valueOf(i + 1)
                    ));
                }
            }
            case "dictionary" -> {
                Map<String, String> dict = parseDictionary(raw);
                int idx = 0;
                for (Map.Entry<String, String> en : dict.entrySet()) {
                    Map<String, String> map = new LinkedHashMap<>();
                    map.put(itemVar, objectMapper.writeValueAsString(Map.of("key", en.getKey(), "value", en.getValue())));
                    map.put(itemVar + ".key", en.getKey());
                    map.put(itemVar + ".value", en.getValue());
                    map.put(itemVar + "_index", String.valueOf(idx));
                    map.put(itemVar + "_number", String.valueOf(idx + 1));
                    out.add(map);
                    idx++;
                }
            }
            default -> {
                int total = Math.max(0, Math.min(10000, timesCount));
                for (int i = 0; i < total; i++) {
                    out.add(Map.of(
                            itemVar, String.valueOf(i + 1),
                            itemVar + "_index", String.valueOf(i),
                            itemVar + "_number", String.valueOf(i + 1)
                    ));
                }
            }
        }
        return out;
    }

    private String resolveExpr(String expr, Map<String, String> vars) {
        String trimmed = expr == null ? "" : expr.trim();
        String direct = resolveVariableExpression(trimmed, vars);
        if (direct != null) return direct;
        return substituteVariables(expr == null ? "" : expr, vars);
    }

    private String substituteVariables(String text, Map<String, String> vars) {
        if (text == null || text.isEmpty()) return "";
        Matcher m = VAR_EXPR_PATTERN.matcher(text);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String resolved = resolveVariableExpression(m.group(1), vars);
            m.appendReplacement(sb, Matcher.quoteReplacement(resolved != null ? resolved : m.group(0)));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private String resolveVariableExpression(String expr, Map<String, String> vars) {
        if (expr == null || expr.isBlank()) return null;
        String clean = expr.trim();
        if (vars.containsKey(clean)) return vars.get(clean);

        Matcher idxM = INDEX_EXPR_PATTERN.matcher(clean);
        if (idxM.matches()) {
            String base = idxM.group(1);
            int idx = Integer.parseInt(idxM.group(2));
            String col = idxM.group(3);
            if (!vars.containsKey(base)) return null;
            List<Map<String, String>> rows = parseTableRows(vars.get(base));
            if (!rows.isEmpty()) {
                if (idx < 0 || idx >= rows.size()) return "";
                Map<String, String> row = rows.get(idx);
                if (col == null) {
                    try { return objectMapper.writeValueAsString(row); } catch (Exception e) { return ""; }
                }
                if (row.containsKey(col)) return row.get(col);
                for (Map.Entry<String, String> en : row.entrySet()) {
                    if (en.getKey().equalsIgnoreCase(col)) return en.getValue();
                }
                return "";
            }
            List<String> items = parseListItems(vars.get(base));
            return (idx >= 0 && idx < items.size()) ? items.get(idx) : "";
        }

        int dot = clean.indexOf('.');
        if (dot > 0) {
            String base = clean.substring(0, dot);
            String prop = clean.substring(dot + 1);
            if (!vars.containsKey(base)) return null;
            String raw = vars.get(base);
            if ("length".equals(prop)) {
                List<Map<String, String>> rows = parseTableRows(raw);
                if (!rows.isEmpty()) return String.valueOf(rows.size());
                Map<String, String> dict = parseDictionary(raw);
                if (!dict.isEmpty() && raw.trim().startsWith("{")) return String.valueOf(dict.size());
                return String.valueOf(parseListItems(raw).size());
            }
            Map<String, String> dict = parseDictionary(raw);
            if (dict.containsKey(prop)) return dict.get(prop);
            for (Map.Entry<String, String> en : dict.entrySet()) {
                if (en.getKey().equalsIgnoreCase(prop)) return en.getValue();
            }
        }
        return null;
    }

    private List<Map<String, String>> parseTableRows(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) return List.of();
        if (trimmed.startsWith("[")) {
            try {
                List<Map<String, Object>> parsed = objectMapper.readValue(trimmed, new TypeReference<>() {});
                List<Map<String, String>> rows = new ArrayList<>();
                for (Map<String, Object> item : parsed) {
                    Map<String, String> row = new LinkedHashMap<>();
                    for (Map.Entry<String, Object> en : item.entrySet()) {
                        row.put(en.getKey(), en.getValue() == null ? "" : String.valueOf(en.getValue()));
                    }
                    rows.add(row);
                }
                return rows;
            } catch (Exception ignored) {
            }
        }
        String[] lines = trimmed.split("\\r?\\n");
        List<String> nonEmpty = new ArrayList<>();
        for (String l : lines) {
            if (!l.trim().isEmpty()) nonEmpty.add(l.trim());
        }
        if (nonEmpty.size() < 2) return List.of();
        String header = nonEmpty.get(0);
        char delim = countChar(header, ';') > countChar(header, ',') ? ';' : ',';
        List<String> cols = parseCsvLine(header, delim);
        List<Map<String, String>> rows = new ArrayList<>();
        for (int i = 1; i < nonEmpty.size(); i++) {
            List<String> cells = parseCsvLine(nonEmpty.get(i), delim);
            Map<String, String> row = new LinkedHashMap<>();
            for (int c = 0; c < cols.size(); c++) {
                if (!cols.get(c).isEmpty()) {
                    row.put(cols.get(c), c < cells.size() ? cells.get(c) : "");
                }
            }
            rows.add(row);
        }
        return rows;
    }

    private Map<String, String> parseDictionary(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) return Map.of();
        if (trimmed.startsWith("{")) {
            try {
                Map<String, Object> parsed = objectMapper.readValue(trimmed, new TypeReference<>() {});
                Map<String, String> out = new LinkedHashMap<>();
                for (Map.Entry<String, Object> en : parsed.entrySet()) {
                    out.put(en.getKey(), en.getValue() == null ? "" : String.valueOf(en.getValue()));
                }
                return out;
            } catch (Exception ignored) {
            }
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (String line : trimmed.split("\\r?\\n")) {
            String c = line.trim();
            if (c.isEmpty() || c.startsWith("#")) continue;
            int eq = c.indexOf('=');
            int col = c.indexOf(':');
            int sep = eq > 0 ? eq : col;
            if (sep > 0) out.put(c.substring(0, sep).trim(), c.substring(sep + 1).trim());
        }
        return out;
    }

    private List<String> parseListItems(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) return List.of();
        if (trimmed.startsWith("[")) {
            try {
                List<Object> arr = objectMapper.readValue(trimmed, new TypeReference<>() {});
                return arr.stream().map(v -> v == null ? "" : String.valueOf(v)).toList();
            } catch (Exception ignored) {
            }
        }
        List<String> out = new ArrayList<>();
        for (String p : trimmed.split("[\\r\\n,]+")) {
            if (!p.trim().isEmpty()) out.add(p.trim());
        }
        return out;
    }

    private List<String> parseCsvLine(String line, char delim) {
        List<String> res = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQ = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (ch == '"') {
                if (inQ && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cur.append('"');
                    i++;
                } else {
                    inQ = !inQ;
                }
            } else if (ch == delim && !inQ) {
                res.add(cur.toString().trim());
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        res.add(cur.toString().trim());
        return res;
    }

    private int countChar(String s, char c) {
        int cnt = 0;
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) == c) cnt++;
        return cnt;
    }

    private void extractOutputsFromLog(String combined, Set<String> writableVars, Map<String, String> runtimeVars) {
        if (combined == null || combined.isEmpty()) return;
        for (String line : combined.split("\\r?\\n")) {
            Matcher m1 = GHA_OUT_PATTERN.matcher(line);
            if (m1.matches()) {
                if (writableVars.isEmpty() || writableVars.contains(m1.group(1))) {
                    runtimeVars.put(m1.group(1), m1.group(2));
                }
                continue;
            }
            Matcher m2 = PREFIX_OUT_PATTERN.matcher(line);
            if (m2.matches()) {
                if (writableVars.isEmpty() || writableVars.contains(m2.group(1))) {
                    runtimeVars.put(m2.group(1), m2.group(2));
                }
            }
        }
    }

    private Double tryParseDouble(String s) {
        if (s == null || s.trim().isEmpty()) return null;
        try { return Double.parseDouble(s.trim()); } catch (Exception e) { return null; }
    }

    private UUID parseUuid(String raw) {
        if (raw == null || raw.isBlank()) throw new RuntimeException("ID obrigatório não configurado no nó.");
        return UUID.fromString(raw.trim());
    }

    private UUID parseUuidOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try { return UUID.fromString(raw.trim()); } catch (Exception e) { return null; }
    }

    private void putIfNotBlank(Map<String, Object> map, String key, String val) {
        if (val != null && !val.isBlank()) map.put(key, val);
    }
}
