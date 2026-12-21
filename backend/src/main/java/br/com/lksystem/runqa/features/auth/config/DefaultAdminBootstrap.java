package br.com.lksystem.runqa.features.auth.config;

import br.com.lksystem.runqa.features.user.entity.UserEntity;
import br.com.lksystem.runqa.features.user.enums.Role;
import br.com.lksystem.runqa.features.user.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DefaultAdminBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DefaultAdminBootstrap.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.admin.username:admin}")
    private String adminUsername;

    @Value("${app.admin.password:admin123}")
    private String adminPassword;

    @Value("${app.admin.full-name:Administrador}")
    private String adminFullName;

    public DefaultAdminBootstrap(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (userRepository.count() == 0) {
            String normalizedUsername = (adminUsername == null || adminUsername.isBlank())
                    ? "admin"
                    : adminUsername.trim();
            String normalizedPassword = (adminPassword == null || adminPassword.isBlank())
                    ? "admin123"
                    : adminPassword;
            String normalizedFullName = (adminFullName == null || adminFullName.isBlank())
                    ? "Administrador"
                    : adminFullName.trim();

            UserEntity admin = UserEntity.builder()
                    .username(normalizedUsername)
                    .password(passwordEncoder.encode(normalizedPassword))
                    .fullName(normalizedFullName)
                    .role(Role.ADMIN)
                    .active(true)
                    .build();

            userRepository.save(admin);
            log.info("Usuário ADMIN inicial criado automaticamente: {}", normalizedUsername);
        }
    }
}
