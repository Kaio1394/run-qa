package br.com.lksystem.runqa.features.user.service;

import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.exception.UserAlreadyExistsException;
import br.com.lksystem.runqa.features.user.dto.UserCreateDto;
import br.com.lksystem.runqa.features.user.dto.UserDeleteDto;
import br.com.lksystem.runqa.features.user.dto.UserGetDto;
import br.com.lksystem.runqa.features.user.dto.UserUpdateDto;
import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.enums.Role;
import br.com.lksystem.runqa.features.user.repository.UserRepository;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class UserServiceImpl implements UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final MessageSource messageSource;

    public UserServiceImpl(UserRepository userRepository, PasswordEncoder passwordEncoder, MessageSource messageSource) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.messageSource = messageSource;
    }

    @Override
    @Transactional
    public UserGetDto add(UserCreateDto dto) {
        String normalizedUsername = dto.username().trim();
        if (userRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new UserAlreadyExistsException(
                    messageSource.getMessage("exception.user.already.exists", new Object[]{normalizedUsername}, LocaleContextHolder.getLocale())
            );
        }

        UserEntity entity = UserEntity.builder()
                .username(normalizedUsername)
                .password(passwordEncoder.encode(dto.password()))
                .fullName(normalizeOptional(dto.fullName()))
                .role(dto.role() != null ? dto.role() : Role.COMMON)
                .active(true)
                .build();

        return UserGetDto.fromEntity(userRepository.save(entity));
    }

    @Override
    @Transactional(readOnly = true)
    public List<UserGetDto> findAll() {
        return userRepository.findAllByOrderByUsernameAsc().stream()
                .map(UserGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public UserGetDto update(UserUpdateDto dto) {
        UserEntity entity = userRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Usuário não encontrado."));

        if (dto.username() != null && !dto.username().isBlank()) {
            String normalizedUsername = dto.username().trim();
            if (!normalizedUsername.equalsIgnoreCase(entity.getUsername())
                    && userRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
                throw new UserAlreadyExistsException(
                        messageSource.getMessage("exception.user.already.exists", new Object[]{normalizedUsername}, LocaleContextHolder.getLocale())
                );
            }
            entity.setUsername(normalizedUsername);
        }

        if (dto.password() != null && !dto.password().isBlank()) {
            entity.setPassword(passwordEncoder.encode(dto.password()));
        }

        if (dto.fullName() != null) {
            entity.setFullName(normalizeOptional(dto.fullName()));
        }

        if (dto.role() != null) {
            entity.setRole(dto.role());
        }

        if (dto.active() != null) {
            entity.setActive(dto.active());
        }

        return UserGetDto.fromEntity(userRepository.save(entity));
    }

    @Override
    @Transactional
    public void delete(UserDeleteDto dto) {
        UserEntity entity = userRepository.findById(dto.id())
                .orElseThrow(() -> new ResourceNotFoundException("Usuário não encontrado."));
        userRepository.delete(entity);
    }

    private String normalizeOptional(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
