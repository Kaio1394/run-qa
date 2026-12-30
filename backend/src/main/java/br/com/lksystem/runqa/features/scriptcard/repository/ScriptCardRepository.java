package br.com.lksystem.runqa.features.scriptcard.repository;

import br.com.lksystem.runqa.features.scriptcard.entity.ScriptCardEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ScriptCardRepository extends JpaRepository<ScriptCardEntity, UUID> {
    boolean existsByNameIgnoreCase(String name);
    List<ScriptCardEntity> findAllByOrderByUpdatedAtDesc();
}
