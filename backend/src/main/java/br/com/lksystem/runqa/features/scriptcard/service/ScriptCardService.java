package br.com.lksystem.runqa.features.scriptcard.service;

import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardCreateDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardDeleteDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardGetDto;
import br.com.lksystem.runqa.features.scriptcard.dto.ScriptCardUpdateDto;

import java.util.List;

public interface ScriptCardService {
    List<ScriptCardGetDto> findAll();
    ScriptCardGetDto add(ScriptCardCreateDto dto);
    ScriptCardGetDto update(ScriptCardUpdateDto dto);
    void delete(ScriptCardDeleteDto dto);
}
