package br.com.lksystem.runqa.features.dbconnection.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.BusinessException;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionCreateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionDeleteDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionGetDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestResponseDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionUpdateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteResponseDto;
import br.com.lksystem.runqa.features.dbconnection.entity.DbConnectionEntity;
import br.com.lksystem.runqa.features.dbconnection.repository.DbConnectionRepository;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Clob;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class DbConnectionServiceImpl implements DbConnectionService {

    private static final Set<String> SUPPORTED_TYPES = Set.of(
            "ORACLE", "POSTGRESQL", "MYSQL", "SQLSERVER", "H2"
    );

    private static final long SESSION_IDLE_TTL_MS = 5 * 60 * 1000L;

    private static final class ManagedDbSession {
        final String sessionKey;
        final UUID connectionId;
        final ReentrantLock lock = new ReentrantLock();
        final AtomicLong lastUsedAt = new AtomicLong(System.currentTimeMillis());
        Connection connection;

        ManagedDbSession(String sessionKey, UUID connectionId, Connection connection) {
            this.sessionKey = sessionKey;
            this.connectionId = connectionId;
            this.connection = connection;
        }
    }

    private final DbConnectionRepository repository;
    private final ConcurrentHashMap<String, ManagedDbSession> activeSessions = new ConcurrentHashMap<>();
    private final ScheduledExecutorService sessionReaper = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "run-qa-db-session-reaper");
        t.setDaemon(true);
        return t;
    });

    public DbConnectionServiceImpl(DbConnectionRepository repository) {
        this.repository = repository;
        this.sessionReaper.scheduleWithFixedDelay(this::evictIdleSessions, 60, 60, TimeUnit.SECONDS);
    }

    @PreDestroy
    public void shutdownSessions() {
        sessionReaper.shutdownNow();
        for (String key : new ArrayList<>(activeSessions.keySet())) {
            ManagedDbSession s = activeSessions.remove(key);
            if (s != null) {
                closeManagedSession(s);
            }
        }
    }

    private void evictIdleSessions() {
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ManagedDbSession> entry : activeSessions.entrySet()) {
            ManagedDbSession s = entry.getValue();
            if (now - s.lastUsedAt.get() > SESSION_IDLE_TTL_MS && s.lock.tryLock()) {
                try {
                    if (now - s.lastUsedAt.get() > SESSION_IDLE_TTL_MS && activeSessions.remove(entry.getKey(), s)) {
                        closeQuietly(s.connection);
                    }
                } finally {
                    s.lock.unlock();
                }
            }
        }
    }

    private void closeManagedSession(ManagedDbSession s) {
        s.lock.lock();
        try {
            closeQuietly(s.connection);
        } finally {
            s.lock.unlock();
        }
    }

    private void closeSessionsForConnection(UUID connectionId) {
        if (connectionId == null) return;
        for (Map.Entry<String, ManagedDbSession> entry : activeSessions.entrySet()) {
            if (connectionId.equals(entry.getValue().connectionId)) {
                ManagedDbSession removed = activeSessions.remove(entry.getKey());
                if (removed != null) {
                    closeManagedSession(removed);
                }
            }
        }
    }

    private void closeQuietly(Connection conn) {
        if (conn == null) return;
        try {
            if (!conn.isClosed()) {
                conn.close();
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public int closeSession(String sessionKey) {
        if (sessionKey == null || sessionKey.isBlank()) {
            return 0;
        }
        String cleanKey = sessionKey.trim();
        int closedCount = 0;
        for (Map.Entry<String, ManagedDbSession> entry : activeSessions.entrySet()) {
            if (cleanKey.equals(entry.getValue().sessionKey)) {
                ManagedDbSession removed = activeSessions.remove(entry.getKey());
                if (removed != null) {
                    closeManagedSession(removed);
                    closedCount++;
                }
            }
        }
        return closedCount;
    }

    @Override
    @Transactional(readOnly = true)
    public List<DbConnectionGetDto> findAll() {
        return repository.findAllByOrderByNameAsc()
                .stream()
                .map(DbConnectionGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public DbConnectionGetDto add(DbConnectionCreateDto dto) {
        String name = dto.name().trim();
        if (repository.existsByNameIgnoreCase(name)) {
            throw new BusinessException("Já existe uma conexão de banco cadastrada com o nome '" + name + "'.");
        }
        String dbType = normalizeDbType(dto.dbType());
        validateConnectionParams(dbType, dto.host(), dto.jdbcUrl());

        DbConnectionEntity entity = DbConnectionEntity.builder()
                .name(name)
                .dbType(dbType)
                .host(normOpt(dto.host()))
                .port(dto.port())
                .databaseName(normOpt(dto.databaseName()))
                .jdbcUrl(normOpt(dto.jdbcUrl()))
                .username(normOpt(dto.username()))
                .password(dto.password())
                .description(normOpt(dto.description()))
                .active(dto.active() == null || dto.active())
                .createdBy(CurrentUser.get().getUsername())
                .build();

        return DbConnectionGetDto.fromEntity(repository.save(entity));
    }

    @Override
    @Transactional
    public DbConnectionGetDto update(DbConnectionUpdateDto dto) {
        DbConnectionEntity entity = repository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Conexão de banco não encontrada."));

        if (dto.name() != null && !dto.name().isBlank()) {
            String newName = dto.name().trim();
            if (!newName.equalsIgnoreCase(entity.getName()) && repository.existsByNameIgnoreCase(newName)) {
                throw new BusinessException("Já existe uma conexão de banco cadastrada com o nome '" + newName + "'.");
            }
            entity.setName(newName);
        }
        if (dto.dbType() != null && !dto.dbType().isBlank()) {
            entity.setDbType(normalizeDbType(dto.dbType()));
        }
        if (dto.host() != null) {
            entity.setHost(normOpt(dto.host()));
        }
        if (dto.port() != null) {
            entity.setPort(dto.port());
        }
        if (dto.databaseName() != null) {
            entity.setDatabaseName(normOpt(dto.databaseName()));
        }
        if (dto.jdbcUrl() != null) {
            entity.setJdbcUrl(normOpt(dto.jdbcUrl()));
        }
        if (dto.username() != null) {
            entity.setUsername(normOpt(dto.username()));
        }
        if (dto.password() != null && !dto.password().isEmpty()) {
            entity.setPassword(dto.password());
        }
        if (dto.description() != null) {
            entity.setDescription(normOpt(dto.description()));
        }
        if (dto.active() != null) {
            entity.setActive(dto.active());
        }

        DbConnectionGetDto updated = DbConnectionGetDto.fromEntity(repository.save(entity));
        closeSessionsForConnection(entity.getId());
        return updated;
    }

    @Override
    @Transactional
    public void delete(DbConnectionDeleteDto dto) {
        if (!repository.existsById(dto.id())) {
            throw new ResourceNotFoundException("Conexão de banco não encontrada.");
        }
        closeSessionsForConnection(dto.id());
        repository.deleteById(dto.id());
    }

    @Override
    @Transactional(readOnly = true)
    public DbConnectionTestResponseDto testConnection(DbConnectionTestRequestDto dto) {
        long start = System.currentTimeMillis();
        String dbType;
        String host;
        Integer port;
        String databaseName;
        String jdbcUrl;
        String username;
        String password;

        if (dto.connectionId() != null) {
            DbConnectionEntity entity = repository.findById(dto.connectionId())
                    .orElseThrow(() -> new ResourceNotFoundException("Conexão de banco não encontrada."));
            dbType = entity.getDbType();
            host = entity.getHost();
            port = entity.getPort();
            databaseName = entity.getDatabaseName();
            jdbcUrl = entity.getJdbcUrl();
            username = entity.getUsername();
            password = entity.getPassword();
        } else {
            dbType = normalizeDbType(dto.dbType());
            host = normOpt(dto.host());
            port = dto.port();
            databaseName = normOpt(dto.databaseName());
            jdbcUrl = normOpt(dto.jdbcUrl());
            username = normOpt(dto.username());
            password = dto.password();
        }

        String resolvedUrl = resolveJdbcUrl(dbType, host, port, databaseName, jdbcUrl);
        try (Connection conn = openConnection(resolvedUrl, username, password, 8)) {
            boolean valid = conn.isValid(5);
            long elapsed = System.currentTimeMillis() - start;
            return new DbConnectionTestResponseDto(
                    valid,
                    resolvedUrl,
                    elapsed,
                    valid ? "Conexão estabelecida com sucesso (" + elapsed + "ms)." : "Conexão aberta, mas falhou na validação."
            );
        } catch (Exception ex) {
            long elapsed = System.currentTimeMillis() - start;
            return new DbConnectionTestResponseDto(
                    false,
                    resolvedUrl,
                    elapsed,
                    "Falha ao conectar: " + ex.getMessage()
            );
        }
    }

    @Override
    @Transactional(readOnly = true)
    public DbQueryExecuteResponseDto executeQuery(DbQueryExecuteRequestDto dto) {
        DbConnectionEntity entity = repository.findById(dto.connectionId())
                .orElseThrow(() -> new ResourceNotFoundException("Conexão de banco não encontrada."));

        if (!Boolean.TRUE.equals(entity.getActive())) {
            throw new BusinessException("A conexão de banco '" + entity.getName() + "' está inativa.");
        }

        String resolvedUrl = resolveJdbcUrl(
                entity.getDbType(),
                entity.getHost(),
                entity.getPort(),
                entity.getDatabaseName(),
                entity.getJdbcUrl()
        );
        int timeout = (dto.timeoutSeconds() == null || dto.timeoutSeconds() < 1)
                ? 30
                : Math.min(dto.timeoutSeconds(), 300);
        int maxRows = (dto.maxRows() == null || dto.maxRows() < 1)
                ? 500
                : Math.min(dto.maxRows(), 5000);

        List<String> statements = splitSqlStatements(dto.query(), entity.getDbType());
        if (statements.isEmpty()) {
            throw new BusinessException("Nenhum comando SQL válido encontrado.");
        }

        long start = System.currentTimeMillis();
        String sessionKey = normOpt(dto.sessionKey());

        if (sessionKey != null) {
            String mapKey = sessionKey + ":" + entity.getId();
            ManagedDbSession session = activeSessions.computeIfAbsent(mapKey, k -> new ManagedDbSession(sessionKey, entity.getId(), null));
            session.lock.lock();
            try {
                if (session.connection == null || session.connection.isClosed()) {
                    session.connection = openConnection(resolvedUrl, entity.getUsername(), entity.getPassword(), Math.min(timeout, 15));
                }
                session.lastUsedAt.set(System.currentTimeMillis());
                return executeStatementsOnConnection(session.connection, entity.getName(), statements, timeout, maxRows, start);
            } catch (BusinessException bx) {
                throw bx;
            } catch (Exception ex) {
                closeQuietly(session.connection);
                session.connection = null;
                activeSessions.remove(mapKey, session);
                throw new BusinessException("Erro ao executar SQL em '" + entity.getName() + "': " + ex.getMessage());
            } finally {
                session.lastUsedAt.set(System.currentTimeMillis());
                session.lock.unlock();
            }
        }

        try (Connection conn = openConnection(resolvedUrl, entity.getUsername(), entity.getPassword(), Math.min(timeout, 15))) {
            return executeStatementsOnConnection(conn, entity.getName(), statements, timeout, maxRows, start);
        } catch (BusinessException bx) {
            throw bx;
        } catch (Exception ex) {
            throw new BusinessException("Erro ao executar SQL em '" + entity.getName() + "': " + ex.getMessage());
        }
    }

    private DbQueryExecuteResponseDto executeStatementsOnConnection(
            Connection conn,
            String connectionName,
            List<String> statements,
            int timeout,
            int maxRows,
            long start
    ) throws Exception {
        boolean multiStatement = statements.size() > 1;
        boolean originalAutoCommit = conn.getAutoCommit();
        if (multiStatement && originalAutoCommit) {
            conn.setAutoCommit(false);
        } else if (!multiStatement && !originalAutoCommit) {
            conn.setAutoCommit(true);
        }

        List<String> lastColumns = List.of();
        List<Map<String, Object>> lastRows = List.of();
        String lastQueryType = "UPDATE";
        int totalAffected = 0;
        int executedCount = 0;

        try (Statement stmt = conn.createStatement()) {
            stmt.setQueryTimeout(timeout);
            stmt.setMaxRows(maxRows);

            for (String sql : statements) {
                boolean hasResultSet = stmt.execute(sql);
                executedCount++;

                if (hasResultSet) {
                    lastQueryType = "SELECT";
                    try (ResultSet rs = stmt.getResultSet()) {
                        ResultSetMetaData meta = rs.getMetaData();
                        int colCount = meta.getColumnCount();
                        List<String> columns = new ArrayList<>(colCount);
                        for (int i = 1; i <= colCount; i++) {
                            String label = meta.getColumnLabel(i);
                            columns.add((label != null && !label.isBlank()) ? label : meta.getColumnName(i));
                        }

                        List<Map<String, Object>> rows = new ArrayList<>();
                        while (rs.next()) {
                            Map<String, Object> row = new LinkedHashMap<>();
                            for (int i = 1; i <= colCount; i++) {
                                Object val = rs.getObject(i);
                                row.put(columns.get(i - 1), normalizeJdbcValue(val));
                            }
                            rows.add(row);
                        }
                        lastColumns = columns;
                        lastRows = rows;
                    }
                } else {
                    int affected = Math.max(0, stmt.getUpdateCount());
                    totalAffected += affected;
                }
            }

            if (multiStatement) {
                conn.commit();
            }
        } catch (Exception execEx) {
            if (multiStatement) {
                try {
                    conn.rollback();
                } catch (Exception ignored) {
                }
            }
            throw new BusinessException(
                    "Erro no comando #" + (executedCount + 1) + " em '" + connectionName + "': " + execEx.getMessage()
            );
        } finally {
            if (multiStatement) {
                try {
                    conn.setAutoCommit(true);
                } catch (Exception ignored) {
                }
            }
        }

        long elapsed = System.currentTimeMillis() - start;
        if ("SELECT".equals(lastQueryType)) {
            String msg = multiStatement
                    ? executedCount + " comando(s) executado(s). " + lastRows.size() + " linha(s) retornada(s) em " + elapsed + "ms."
                    : lastRows.size() + " linha(s) retornada(s) em " + elapsed + "ms.";
            return new DbQueryExecuteResponseDto(
                    true,
                    "SELECT",
                    lastColumns,
                    lastRows,
                    lastRows.size(),
                    totalAffected,
                    elapsed,
                    msg
            );
        } else {
            String msg = multiStatement
                    ? executedCount + " comando(s) executado(s) com commit. " + totalAffected + " linha(s) afetada(s) em " + elapsed + "ms."
                    : "Comando executado com sucesso. " + totalAffected + " linha(s) afetada(s) em " + elapsed + "ms.";
            return new DbQueryExecuteResponseDto(
                    true,
                    "UPDATE",
                    List.of(),
                    List.of(),
                    0,
                    totalAffected,
                    elapsed,
                    msg
            );
        }
    }

    private List<String> splitSqlStatements(String rawSql, String dbType) {
        String trimmed = rawSql == null ? "" : rawSql.trim();
        if (trimmed.isEmpty()) {
            return List.of();
        }
        String upper = trimmed.toUpperCase(Locale.ROOT);
        // Keep PL/SQL anonymous blocks intact (BEGIN ... END; / DECLARE ... END;)
        if ("ORACLE".equals(dbType) && (upper.startsWith("BEGIN") || upper.startsWith("DECLARE"))) {
            return List.of(trimmed);
        }

        List<String> result = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inSingleQuote = false;
        boolean inDoubleQuote = false;
        boolean inLineComment = false;
        boolean inBlockComment = false;

        int len = trimmed.length();
        for (int i = 0; i < len; i++) {
            char c = trimmed.charAt(i);
            char next = (i + 1 < len) ? trimmed.charAt(i + 1) : '\0';

            if (inLineComment) {
                if (c == '\n') {
                    inLineComment = false;
                    current.append(c);
                }
                continue;
            }
            if (inBlockComment) {
                if (c == '*' && next == '/') {
                    inBlockComment = false;
                    i++;
                }
                continue;
            }

            if (!inSingleQuote && !inDoubleQuote) {
                if (c == '-' && next == '-') {
                    inLineComment = true;
                    i++;
                    continue;
                }
                if (c == '/' && next == '*') {
                    inBlockComment = true;
                    i++;
                    continue;
                }
            }

            if (c == '\'' && !inDoubleQuote) {
                inSingleQuote = !inSingleQuote;
                current.append(c);
                continue;
            }
            if (c == '"' && !inSingleQuote) {
                inDoubleQuote = !inDoubleQuote;
                current.append(c);
                continue;
            }

            if (c == ';' && !inSingleQuote && !inDoubleQuote) {
                String candidate = current.toString().trim();
                if (!candidate.isEmpty()) {
                    result.add(sanitizeSql(candidate, dbType));
                }
                current.setLength(0);
            } else {
                current.append(c);
            }
        }

        String tail = current.toString().trim();
        if (!tail.isEmpty()) {
            result.add(sanitizeSql(tail, dbType));
        }
        return result;
    }

    private Connection openConnection(String jdbcUrl, String username, String password, int loginTimeoutSec) throws Exception {
        DriverManager.setLoginTimeout(loginTimeoutSec);
        Properties props = new Properties();
        if (username != null && !username.isBlank()) {
            props.setProperty("user", username);
        }
        if (password != null) {
            props.setProperty("password", password);
        }
        return DriverManager.getConnection(jdbcUrl, props);
    }

    private String resolveJdbcUrl(String dbType, String host, Integer port, String databaseName, String customJdbcUrl) {
        if (customJdbcUrl != null && !customJdbcUrl.isBlank()) {
            return customJdbcUrl.trim();
        }
        String h = (host == null || host.isBlank()) ? "localhost" : host.trim();
        String db = (databaseName == null) ? "" : databaseName.trim();

        return switch (dbType) {
            case "ORACLE" -> {
                int p = (port != null) ? port : 1521;
                if (db.startsWith(":")) {
                    yield "jdbc:oracle:thin:@" + h + ":" + p + db;
                }
                yield "jdbc:oracle:thin:@//" + h + ":" + p + "/" + db;
            }
            case "POSTGRESQL" -> {
                int p = (port != null) ? port : 5432;
                yield "jdbc:postgresql://" + h + ":" + p + "/" + db;
            }
            case "MYSQL" -> {
                int p = (port != null) ? port : 3306;
                yield "jdbc:mysql://" + h + ":" + p + "/" + db;
            }
            case "SQLSERVER" -> {
                int p = (port != null) ? port : 1433;
                yield "jdbc:sqlserver://" + h + ":" + p + ";databaseName=" + db + ";encrypt=true;trustServerCertificate=true";
            }
            case "H2" -> db.startsWith("jdbc:h2:") ? db : "jdbc:h2:mem:" + (db.isBlank() ? "runqa" : db);
            default -> throw new BusinessException("Tipo de banco não suportado: " + dbType);
        };
    }

    private String sanitizeSql(String rawSql, String dbType) {
        String trimmed = rawSql.trim();
        // Oracle throws ORA-00911 on trailing ';' for standard SQL (except PL/SQL blocks ending with END;)
        if ("ORACLE".equals(dbType) && trimmed.endsWith(";")) {
            String upper = trimmed.toUpperCase(Locale.ROOT);
            if (!upper.endsWith("END;")) {
                trimmed = trimmed.substring(0, trimmed.length() - 1).trim();
            }
        }
        return trimmed;
    }

    private Object normalizeJdbcValue(Object val) throws Exception {
        if (val == null) return null;
        if (val instanceof Clob clob) {
            return clob.getSubString(1, (int) Math.min(clob.length(), 100_000));
        }
        if (val instanceof Number || val instanceof Boolean || val instanceof String) {
            return val;
        }
        return val.toString();
    }

    private String normalizeDbType(String raw) {
        String type = (raw == null || raw.isBlank()) ? "ORACLE" : raw.trim().toUpperCase(Locale.ROOT);
        if (!SUPPORTED_TYPES.contains(type)) {
            throw new BusinessException("Tipo de banco inválido: " + type + ". Use ORACLE, POSTGRESQL, MYSQL, SQLSERVER ou H2.");
        }
        return type;
    }

    private void validateConnectionParams(String dbType, String host, String jdbcUrl) {
        if ((jdbcUrl == null || jdbcUrl.isBlank()) && (host == null || host.isBlank()) && !"H2".equals(dbType)) {
            throw new BusinessException("Informe o Host ou a JDBC URL da conexão.");
        }
    }

    private String normOpt(String val) {
        return (val == null || val.isBlank()) ? null : val.trim();
    }
}
