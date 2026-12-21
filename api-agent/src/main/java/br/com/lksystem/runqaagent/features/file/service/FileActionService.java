package br.com.lksystem.runqaagent.features.file.service;

import br.com.lksystem.runqaagent.exception.BusinessException;
import br.com.lksystem.runqaagent.features.file.dto.FileActionRequestDto;
import br.com.lksystem.runqaagent.features.file.dto.FileActionResponseDto;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

@Service
public class FileActionService {

    public FileActionResponseDto execute(FileActionRequestDto request) {
        Path target = Path.of(request.path().trim());
        boolean overwrite = request.overwrite() == null || request.overwrite();

        try {
            return switch (request.action()) {
                case READ -> {
                    if (!Files.exists(target)) {
                        throw new BusinessException("Arquivo não encontrado: " + target);
                    }
                    if (Files.isDirectory(target)) {
                        throw new BusinessException("O caminho informado é uma pasta, não um arquivo: " + target);
                    }
                    String text = Files.readString(target, StandardCharsets.UTF_8);
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            "Arquivo lido com sucesso.", text, true, null);
                }
                case WRITE -> {
                    ensureParentDir(target);
                    String body = request.content() != null ? request.content() : "";
                    Files.writeString(target, body, StandardCharsets.UTF_8,
                            StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE);
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            "Arquivo gravado com sucesso.", body, true, null);
                }
                case APPEND -> {
                    ensureParentDir(target);
                    String body = request.content() != null ? request.content() : "";
                    String line = body.endsWith("\n") ? body : body + System.lineSeparator();
                    Files.writeString(target, line, StandardCharsets.UTF_8,
                            StandardOpenOption.CREATE, StandardOpenOption.APPEND, StandardOpenOption.WRITE);
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            "Conteúdo acrescentado ao arquivo com sucesso.", body, true, null);
                }
                case COPY -> {
                    if (!Files.exists(target)) {
                        throw new BusinessException("Arquivo de origem não encontrado: " + target);
                    }
                    Path dest = requireDestination(request.destinationPath());
                    ensureParentDir(dest);
                    if (overwrite) {
                        Files.copy(target, dest, StandardCopyOption.REPLACE_EXISTING);
                    } else {
                        Files.copy(target, dest);
                    }
                    yield new FileActionResponseDto(true, request.action(), dest.toString(),
                            "Arquivo copiado de " + target + " para " + dest + ".", null, true, null);
                }
                case MOVE -> {
                    if (!Files.exists(target)) {
                        throw new BusinessException("Arquivo de origem não encontrado: " + target);
                    }
                    Path dest = requireDestination(request.destinationPath());
                    ensureParentDir(dest);
                    if (overwrite) {
                        Files.move(target, dest, StandardCopyOption.REPLACE_EXISTING);
                    } else {
                        Files.move(target, dest);
                    }
                    yield new FileActionResponseDto(true, request.action(), dest.toString(),
                            "Arquivo movido de " + target + " para " + dest + ".", null, true, null);
                }
                case DELETE -> {
                    if (!Files.exists(target)) {
                        yield new FileActionResponseDto(true, request.action(), target.toString(),
                                "Arquivo/pasta já não existia.", null, false, null);
                    }
                    if (Files.isDirectory(target)) {
                        try (Stream<Path> walk = Files.walk(target)) {
                            for (Path p : walk.sorted(Comparator.reverseOrder()).toList()) {
                                Files.deleteIfExists(p);
                            }
                        }
                    } else {
                        Files.deleteIfExists(target);
                    }
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            "Removido com sucesso: " + target, null, false, null);
                }
                case EXISTS -> {
                    boolean exists = Files.exists(target);
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            exists ? "Caminho existe." : "Caminho não encontrado.",
                            String.valueOf(exists), exists, null);
                }
                case LIST_DIR -> {
                    if (!Files.exists(target) || !Files.isDirectory(target)) {
                        throw new BusinessException("Diretório inválido ou inexistente: " + target);
                    }
                    List<String> entries;
                    try (Stream<Path> stream = Files.list(target)) {
                        entries = stream
                                .map(p -> p.getFileName().toString())
                                .sorted()
                                .toList();
                    }
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            entries.size() + " item(ns) encontrado(s).",
                            String.join("\n", entries), true, entries);
                }
                case MKDIR -> {
                    Files.createDirectories(target);
                    yield new FileActionResponseDto(true, request.action(), target.toString(),
                            "Diretório garantido com sucesso: " + target, null, true, null);
                }
            };
        } catch (BusinessException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new BusinessException("Erro na operação de arquivo (" + request.action() + "): " + ex.getMessage());
        }
    }

    private void ensureParentDir(Path target) throws IOException {
        Path parent = target.getParent();
        if (parent != null && !Files.exists(parent)) {
            Files.createDirectories(parent);
        }
    }

    private Path requireDestination(String destinationPath) {
        if (destinationPath == null || destinationPath.isBlank()) {
            throw new BusinessException("Caminho de destino é obrigatório para esta ação.");
        }
        return Path.of(destinationPath.trim());
    }
}
