package br.com.lksystem.runqaagent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class RunQaAgentIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Value("${security.jwt.secret}")
    private String jwtSecret;

    @Value("${security.jwt.issuer}")
    private String jwtIssuer;

    @DynamicPropertySource
    static void configureShellForHostOs(DynamicPropertyRegistry registry) {
        boolean isWindows = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
        if (isWindows) {
            registry.add("agent.script.shell", () -> "cmd.exe");
            registry.add("agent.script.shell-flag", () -> "/c");
        } else {
            registry.add("agent.script.shell", () -> "/bin/bash");
            registry.add("agent.script.shell-flag", () -> "-c");
        }
    }

    @Test
    void shouldExposePublicHealthAndVersionWithoutAuth() throws Exception {
        mockMvc.perform(get("/api/v1/public/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.service").value("run-qa-agent"));

        mockMvc.perform(get("/api/v1/public/version"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").isNotEmpty());
    }

    @Test
    void shouldRejectUnauthenticatedAndInvalidSecretTokens() throws Exception {
        mockMvc.perform(post("/api/v1/scripts/execute")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("script", "echo hi"))))
                .andExpect(status().isUnauthorized());

        String wrongToken = createToken("wrong-secret-key-must-be-at-least-32-bytes-long-000", jwtIssuer, "admin", "ADMIN");
        mockMvc.perform(post("/api/v1/scripts/execute")
                        .header("Authorization", "Bearer " + wrongToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("script", "echo hi"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void shouldAuthenticateWithSharedJwtAndExecuteScriptAsynchronously() throws Exception {
        String validToken = createToken(jwtSecret, jwtIssuer, "qa_admin", "ADMIN");

        MvcResult accepted = mockMvc.perform(post("/api/v1/scripts/execute")
                        .header("Authorization", "Bearer " + validToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "script", "echo RUN_QA_OK",
                                "timeoutSeconds", 15
                        ))))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.executionId").isNotEmpty())
                .andExpect(jsonPath("$.requestedBy").value("qa_admin"))
                .andReturn();

        String executionId = objectMapper.readTree(accepted.getResponse().getContentAsString())
                .get("executionId").asText();

        JsonNode finalNode = null;
        for (int i = 0; i < 30; i++) {
            MvcResult poll = mockMvc.perform(get("/api/v1/scripts/" + executionId)
                            .header("Authorization", "Bearer " + validToken))
                    .andExpect(status().isOk())
                    .andReturn();

            finalNode = objectMapper.readTree(poll.getResponse().getContentAsString());
            String st = finalNode.get("status").asText();
            if ("SUCCEEDED".equals(st) || "FAILED".equals(st) || "TIMED_OUT".equals(st)) {
                break;
            }
            Thread.sleep(200);
        }

        assertThat(finalNode).isNotNull();
        assertThat(finalNode.get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(finalNode.get("exitCode").asInt()).isEqualTo(0);
        assertThat(finalNode.get("stdout").asText()).contains("RUN_QA_OK");
    }

    @Test
    void shouldExecuteCrossPlatformFileActions() throws Exception {
        String validToken = createToken(jwtSecret, jwtIssuer, "qa_admin", "ADMIN");
        java.nio.file.Path tempDir = java.nio.file.Files.createTempDirectory("run-qa-file-test");
        java.nio.file.Path fileA = tempDir.resolve("sample.txt");
        java.nio.file.Path fileB = tempDir.resolve("copied.txt");

        try {
            // WRITE
            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "WRITE",
                                    "path", fileA.toString(),
                                    "content", "Linha 1"
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.success").value(true));

            // APPEND
            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "APPEND",
                                    "path", fileA.toString(),
                                    "content", "\nLinha 2"
                            ))))
                    .andExpect(status().isOk());

            // READ
            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "READ",
                                    "path", fileA.toString()
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.content").value(org.hamcrest.Matchers.containsString("Linha 1")));

            // COPY + EXISTS + LIST_DIR + DELETE
            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "COPY",
                                    "path", fileA.toString(),
                                    "destinationPath", fileB.toString()
                            ))))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "EXISTS",
                                    "path", fileB.toString()
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.exists").value(true));

            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "LIST_DIR",
                                    "path", tempDir.toString()
                            ))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.entries").isArray());
        } finally {
            mockMvc.perform(post("/api/v1/files/action")
                            .header("Authorization", "Bearer " + validToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "action", "DELETE",
                                    "path", tempDir.toString()
                            ))))
                    .andExpect(status().isOk());
        }
    }

    private String createToken(String secret, String issuer, String username, String role) {
        Date now = new Date();
        return Jwts.builder()
                .setIssuer(issuer)
                .setSubject(UUID.randomUUID().toString())
                .claim("username", username)
                .claim("role", role)
                .setIssuedAt(now)
                .setExpiration(new Date(now.getTime() + 60_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)), SignatureAlgorithm.HS256)
                .compact();
    }
}
