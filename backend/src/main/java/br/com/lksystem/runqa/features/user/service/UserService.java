package br.com.lksystem.runqa.features.user.service;

import br.com.lksystem.runqa.common.service.BaseService;
import br.com.lksystem.runqa.features.user.dto.UserCreateDto;
import br.com.lksystem.runqa.features.user.dto.UserDeleteDto;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import br.com.lksystem.runqa.features.user.dto.UserUpdateDto;

public interface UserService extends BaseService<UserCreateDto, UserUpdateDto, UserGetDto, UserDeleteDto> {
}
