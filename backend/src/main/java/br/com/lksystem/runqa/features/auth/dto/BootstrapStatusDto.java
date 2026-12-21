package br.com.lksystem.runqa.features.auth.dto;

public record BootstrapStatusDto(
        boolean registrationOpen,
        boolean firstUserBootstrap
) {
}
