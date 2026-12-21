package br.com.lksystem.runqa.features.dbconnection.repository;

import br.com.lksystem.runqa.features.dbconnection.entity.DbConnectionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface DbConnectionRepository extends JpaRepository<DbConnectionEntity, UUID> {
    boolean existsByNameIgnoreCase(String name);
    List<DbConnectionEntity> findAllByOrderByNameAsc();
}
