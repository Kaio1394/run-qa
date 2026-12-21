package br.com.lksystem.runqaagent.common.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;

@Configuration
public class AsyncConfig {

    @Value("${agent.script.max-concurrent-jobs:4}")
    private int maxConcurrentJobs;

    @Bean(name = "scriptExecutor")
    public Executor scriptExecutor() {
        int poolSize = Math.max(1, maxConcurrentJobs);
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(poolSize);
        executor.setMaxPoolSize(poolSize);
        executor.setQueueCapacity(200);
        executor.setThreadNamePrefix("script-exec-");
        executor.initialize();
        return executor;
    }
}
