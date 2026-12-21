package br.com.lksystem.runqa.features.tibcotemplate.repository;

import br.com.lksystem.runqa.features.tibcotemplate.entity.TibcoTemplateEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TibcoTemplateRepository extends JpaRepository<TibcoTemplateEntity, UUID> {
    boolean existsByNameIgnoreCase(String name);
    List<TibcoTemplateEntity> findAllByOrderByUpdatedAtDesc();
}
