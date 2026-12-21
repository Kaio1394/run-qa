package br.com.lksystem.runqaagent;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;

@SpringBootApplication
@EnableAsync
public class RunQaAgentApplication {

    public static void main(String[] args) {
        SpringApplication.run(RunQaAgentApplication.class, args);
    }
}
