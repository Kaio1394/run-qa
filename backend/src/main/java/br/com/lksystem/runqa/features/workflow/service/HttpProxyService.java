package br.com.lksystem.runqa.features.workflow.service;

import br.com.lksystem.runqa.features.workflow.dto.HttpProxyRequestDto;
import br.com.lksystem.runqa.features.workflow.dto.HttpProxyResponseDto;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class HttpProxyService {

    private static final Set<String> ALLOWED_METHODS = Set.of("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD");
    private static final Set<String> RESTRICTED_HEADERS = Set.of("host", "content-length", "connection", "transfer-encoding");

    private final HttpClient httpClient;

    public HttpProxyService() {
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public HttpProxyResponseDto execute(HttpProxyRequestDto request) {
        long start = System.currentTimeMillis();
        String method = request.method().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_METHODS.contains(method)) {
            return new HttpProxyResponseDto(false, null, "", 0L, "Método HTTP não suportado: " + method);
        }

        URI uri;
        try {
            String rawUrl = request.url().trim();
            String withScheme = (rawUrl.startsWith("http://") || rawUrl.startsWith("https://"))
                    ? rawUrl
                    : "https://" + rawUrl;
            uri = URI.create(withScheme);
            if (uri.getHost() == null || uri.getHost().isBlank()) {
                throw new IllegalArgumentException("Host não identificado.");
            }
        } catch (IllegalArgumentException ex) {
            return new HttpProxyResponseDto(false, null, "", 0L, "URL inválida: " + ex.getMessage());
        }

        int timeout = request.timeoutSeconds() != null ? request.timeoutSeconds() : 30;

        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(Duration.ofSeconds(timeout));

            if (request.headers() != null) {
                for (Map.Entry<String, String> entry : request.headers().entrySet()) {
                    if (entry.getKey() == null || entry.getKey().isBlank() || entry.getValue() == null) {
                        continue;
                    }
                    String key = entry.getKey().trim();
                    if (!RESTRICTED_HEADERS.contains(key.toLowerCase(Locale.ROOT))) {
                        builder.header(key, entry.getValue());
                    }
                }
            }

            HttpRequest.BodyPublisher bodyPublisher =
                    (request.body() != null && !request.body().isEmpty() && !method.equals("GET") && !method.equals("HEAD"))
                            ? HttpRequest.BodyPublishers.ofString(request.body(), StandardCharsets.UTF_8)
                            : HttpRequest.BodyPublishers.noBody();

            builder.method(method, bodyPublisher);

            HttpResponse<String> response = httpClient.send(
                    builder.build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)
            );
            long duration = System.currentTimeMillis() - start;
            return new HttpProxyResponseDto(true, response.statusCode(), response.body(), duration, null);
        } catch (Exception ex) {
            long duration = System.currentTimeMillis() - start;
            String detail = (ex.getMessage() != null && !ex.getMessage().isBlank())
                    ? ex.getMessage()
                    : ex.getClass().getSimpleName();
            return new HttpProxyResponseDto(false, null, "", duration, "Falha na requisição HTTP: " + detail);
        }
    }
}
