package br.com.lksystem.runqa.features.dbconnection.dto;

import java.util.List;
import java.util.Map;

public record DbQueryExecuteResponseDto(
        boolean success,
        String queryType,
        List<String> columns,
        List<Map<String, Object>> rows,
        int rowCount,
        int affectedRows,
        long durationMs,
        String message
) {
}
