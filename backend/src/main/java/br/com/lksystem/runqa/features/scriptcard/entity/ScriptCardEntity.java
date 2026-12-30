package br.com.lksystem.runqa.features.scriptcard.entity;

import br.com.lksystem.runqa.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "tb_script_cards")
public class ScriptCardEntity extends BaseEntity {

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "category", nullable = false, length = 40)
    private String category;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "agent_id", nullable = false)
    private UUID agentId;

    @Column(name = "script_path", nullable = false, length = 500)
    private String scriptPath;

    @Column(name = "arguments", length = 500)
    private String arguments;

    @Column(name = "working_directory", length = 500)
    private String workingDirectory;

    @Column(name = "timeout_seconds", nullable = false)
    private Integer timeoutSeconds;

    @Column(name = "created_by", length = 100)
    private String createdBy;
}
