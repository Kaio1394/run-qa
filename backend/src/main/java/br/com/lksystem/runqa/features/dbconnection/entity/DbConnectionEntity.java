package br.com.lksystem.runqa.features.dbconnection.entity;

import br.com.lksystem.runqa.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "tb_db_connections")
public class DbConnectionEntity extends BaseEntity {

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "db_type", nullable = false, length = 30)
    @Builder.Default
    private String dbType = "ORACLE";

    @Column(name = "host", length = 255)
    private String host;

    @Column(name = "port")
    private Integer port;

    @Column(name = "database_name", length = 255)
    private String databaseName;

    @Column(name = "jdbc_url", length = 500)
    private String jdbcUrl;

    @Column(name = "username", length = 150)
    private String username;

    @Column(name = "password", length = 255)
    private String password;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "active", nullable = false)
    @Builder.Default
    private Boolean active = true;

    @Column(name = "created_by", length = 100)
    private String createdBy;
}
