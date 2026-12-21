package br.com.lksystem.runqaagent.features.version;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/public/version")
public class VersionController {

    private final BuildProperties build;

    public VersionController(ObjectProvider<BuildProperties> build) {
        this.build = build.getIfAvailable();
    }

    @GetMapping
    public Map<String, Object> version() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", build != null ? build.getArtifact() : "run-qa-agent");
        m.put("version", build != null ? build.getVersion() : "dev");
        m.put("commit", build != null ? build.get("commit") : "local");
        m.put("buildTime", build != null && build.getTime() != null ? build.getTime().toString() : null);
        return m;
    }
}
