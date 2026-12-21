package br.com.lksystem.runqa.features.tibcotemplate.service;

import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateCreateDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateDeleteDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateGetDto;
import br.com.lksystem.runqa.features.tibcotemplate.dto.TibcoTemplateUpdateDto;

import java.util.List;

public interface TibcoTemplateService {
    List<TibcoTemplateGetDto> findAll();
    TibcoTemplateGetDto add(TibcoTemplateCreateDto dto);
    TibcoTemplateGetDto update(TibcoTemplateUpdateDto dto);
    void delete(TibcoTemplateDeleteDto dto);
}
