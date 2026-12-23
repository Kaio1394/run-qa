package br.com.lksystem.runqa;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class RunQaApiApplication {

    public static void main(String[] args) {
        SpringApplication.run(RunQaApiApplication.class, args);
    }
}
