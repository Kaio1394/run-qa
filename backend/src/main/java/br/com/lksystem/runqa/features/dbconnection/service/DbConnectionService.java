package br.com.lksystem.runqa.features.dbconnection.service;

import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionCreateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionDeleteDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionGetDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionTestResponseDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbConnectionUpdateDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteRequestDto;
import br.com.lksystem.runqa.features.dbconnection.dto.DbQueryExecuteResponseDto;

import java.util.List;

public interface DbConnectionService {
    List<DbConnectionGetDto> findAll();
    DbConnectionGetDto add(DbConnectionCreateDto dto);
    DbConnectionGetDto update(DbConnectionUpdateDto dto);
    void delete(DbConnectionDeleteDto dto);
    DbConnectionTestResponseDto testConnection(DbConnectionTestRequestDto dto);
    DbQueryExecuteResponseDto executeQuery(DbQueryExecuteRequestDto dto);
    int closeSession(String sessionKey);
}
