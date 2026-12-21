package br.com.lksystem.runqa.features.agentapi.repository;

import br.com.lksystem.runqa.features.agentapi.entity.AgentApiEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AgentApiRepository extends JpaRepository<AgentApiEntity, UUID> {
    List<AgentApiEntity> findAllByOrderByNameAsc();
    boolean existsByNameIgnoreCase(String name);
}
