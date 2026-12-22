package br.com.lksystem.runqa;

import br.com.lksystem.runqa.features.agentapi.repository.AgentApiRepository;
import br.com.lksystem.runqa.features.auth.config.DefaultAdminBootstrap;
import br.com.lksystem.runqa.features.execution.repository.WorkflowExecutionRepository;
import br.com.lksystem.runqa.features.user.repository.UserRepository;
import br.com.lksystem.runqa.features.workflow.repository.WorkflowRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class RunQaApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AgentApiRepository agentApiRepository;

    @Autowired
    private WorkflowRepository workflowRepository;

    @Autowired
    private WorkflowExecutionRepository workflowExecutionRepository;

    @Autowired
    private DefaultAdminBootstrap defaultAdminBootstrap;

    @Test
    void shouldExposePublicVersion() throws Exception {
        mockMvc.perform(get("/api/v1/public/version"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").isNotEmpty())
                .andExpect(jsonPath("$.version").isNotEmpty());
    }

    @Test
    void shouldBootstrapAdminBlockSubsequentPublicRegisterAndEnforceRoleRules() throws Exception {
        // Isolated inside @Transactional (rolled back automatically after test)
        workflowExecutionRepository.deleteAll();
        workflowRepository.deleteAll();
        agentApiRepository.deleteAll();
        userRepository.deleteAll();
        userRepository.flush();

        // Seed default ADMIN user (simulates fresh install startup)
        defaultAdminBootstrap.run(null);

        mockMvc.perform(get("/api/v1/auth/bootstrap-status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firstUserBootstrap").value(false))
                .andExpect(jsonPath("$.registrationOpen").value(false));

        // Public registration must always be blocked when app.registration.enabled=false
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "outsider",
                                "password", "secret123"
                        ))))
                .andExpect(status().isForbidden());

        // Login with default seeded ADMIN
        MvcResult adminLogin = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "admin",
                                "password", "admin123"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.username").value("admin"))
                .andExpect(jsonPath("$.user.role").value("ADMIN"))
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        String adminToken = objectMapper.readTree(adminLogin.getResponse().getContentAsString())
                .get("token").asText();

        // /api/v1/me returns current admin
        mockMvc.perform(get("/api/v1/me")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("admin"))
                .andExpect(jsonPath("$.role").value("ADMIN"));

        // Admin creates COMMON user
        mockMvc.perform(post("/api/v1/users")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "tester_qa",
                                "password", "tester123",
                                "role", "COMMON"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("tester_qa"))
                .andExpect(jsonPath("$.role").value("COMMON"));

        // Login as COMMON user
        MvcResult commonLogin = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "tester_qa",
                                "password", "tester123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();

        String commonToken = objectMapper.readTree(commonLogin.getResponse().getContentAsString())
                .get("token").asText();

        // COMMON user changes own password (wrong currentPassword -> 400, valid -> 204)
        mockMvc.perform(put("/api/v1/me/password")
                        .header("Authorization", "Bearer " + commonToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "wrongpass",
                                "newPassword", "newtester123"
                        ))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/v1/me/password")
                        .header("Authorization", "Bearer " + commonToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "tester123",
                                "newPassword", "newtester123"
                        ))))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "tester_qa",
                                "password", "newtester123"
                        ))))
                .andExpect(status().isOk());

        // COMMON user cannot access /api/v1/users
        mockMvc.perform(get("/api/v1/users")
                        .header("Authorization", "Bearer " + commonToken))
                .andExpect(status().isForbidden());

        // COMMON user cannot create agent-apis
        mockMvc.perform(post("/api/v1/agent-apis")
                        .header("Authorization", "Bearer " + commonToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Agente QA",
                                "url", "http://localhost",
                                "port", 9999
                        ))))
                .andExpect(status().isForbidden());

        // ADMIN creates, updates, lists, and deletes an Agent API
        MvcResult createdAgent = mockMvc.perform(post("/api/v1/agent-apis")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Agente Principal",
                                "url", "http://127.0.0.1",
                                "port", 8089,
                                "description", "Agente de testes"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Agente Principal"))
                .andReturn();

        JsonNode agentNode = objectMapper.readTree(createdAgent.getResponse().getContentAsString());
        String agentId = agentNode.get("id").asText();
        assertThat(agentId).isNotBlank();

        // COMMON user can GET agent-apis and POST discover
        mockMvc.perform(get("/api/v1/agent-apis")
                        .header("Authorization", "Bearer " + commonToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Agente Principal"));

        mockMvc.perform(post("/api/v1/agent-apis/discover")
                        .header("Authorization", "Bearer " + commonToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "url", "127.0.0.1",
                                "port", 1
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resolvedUrl").value("http://127.0.0.1:1/"));

        // ADMIN updates Agent API
        mockMvc.perform(put("/api/v1/agent-apis")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "id", agentId,
                                "name", "Agente Atualizado",
                                "active", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Agente Atualizado"))
                .andExpect(jsonPath("$.active").value(false));

        // ADMIN deletes Agent API
        mockMvc.perform(delete("/api/v1/agent-apis")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "id", agentId
                        ))))
                .andExpect(status().isNoContent());

        // Workflow CRUD (authenticated user)
        MvcResult createdWorkflow = mockMvc.perform(post("/api/v1/workflows")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Fluxo QA Teste",
                                "description", "Validação inicial",
                                "nodesJson", "[{\"id\":\"n1\",\"kind\":\"log\",\"logPath\":\"/tmp/test.log\"}]"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Fluxo QA Teste"))
                .andExpect(jsonPath("$.createdBy").value("admin"))
                .andReturn();

        String workflowId = objectMapper.readTree(createdWorkflow.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(get("/api/v1/workflows")
                        .header("Authorization", "Bearer " + commonToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Fluxo QA Teste"));

        mockMvc.perform(put("/api/v1/workflows")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "id", workflowId,
                                "name", "Fluxo QA Atualizado"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Fluxo QA Atualizado"));

        // Execution audit: ADMIN executes, COMMON sees all executions with executedBy
        MvcResult startedExec = mockMvc.perform(post("/api/v1/executions")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "workflowId", workflowId,
                                "workflowName", "Fluxo QA Atualizado"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.executedBy").value("admin"))
                .andExpect(jsonPath("$.status").value("RUNNING"))
                .andReturn();

        String executionId = objectMapper.readTree(startedExec.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(put("/api/v1/executions/" + executionId + "/finish")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "SUCCEEDED",
                                "consoleOutput", "OK",
                                "durationMs", 120
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUCCEEDED"));

        mockMvc.perform(get("/api/v1/executions")
                        .header("Authorization", "Bearer " + commonToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].workflowName").value("Fluxo QA Atualizado"))
                .andExpect(jsonPath("$[0].executedBy").value("admin"));

        mockMvc.perform(delete("/api/v1/workflows")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "id", workflowId
                        ))))
                .andExpect(status().isNoContent());

        // DB Connection CRUD + live SQL execution (H2 in-memory)
        MvcResult createdDb = mockMvc.perform(post("/api/v1/db-connections")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "H2 Teste QA",
                                "dbType", "H2",
                                "jdbcUrl", "jdbc:h2:mem:qa_node_test;DB_CLOSE_DELAY=-1",
                                "username", "sa",
                                "password", ""
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("H2 Teste QA"))
                .andReturn();

        String dbConnId = objectMapper.readTree(createdDb.getResponse().getContentAsString())
                .get("id").asText();

        mockMvc.perform(post("/api/v1/db-connections/execute")
                        .header("Authorization", "Bearer " + commonToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "connectionId", dbConnId,
                                "query", "CREATE TABLE tb_multi_test (id INT); INSERT INTO tb_multi_test VALUES (1); INSERT INTO tb_multi_test VALUES (2); SELECT COUNT(*) AS TOTAL FROM tb_multi_test;"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.queryType").value("SELECT"))
                .andExpect(jsonPath("$.rowCount").value(1))
                .andExpect(jsonPath("$.affectedRows").value(2))
                .andExpect(jsonPath("$.rows[0].TOTAL").value(2));

        mockMvc.perform(delete("/api/v1/db-connections")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "id", dbConnId
                        ))))
                .andExpect(status().isNoContent());
    }
}
