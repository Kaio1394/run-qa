import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { Download, FileJson, Pencil, Plus, Radio, Save, Tag, Trash2, Upload, X } from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  createTibcoTemplate,
  deleteTibcoTemplate,
  getTibcoTemplates,
  TibcoTemplateDto,
  updateTibcoTemplate,
} from '../api/client';

interface ParsedTagRow {
  msgIndex: number;
  groupIndex: number;
  tagId: string;
  type: string;
  value: string;
}

interface ParsedTibcoTemplate {
  valid: boolean;
  tags: ParsedTagRow[];
}

const TIBCO_TAG_TYPES = ['STRING', 'FIX', 'LONG', 'INT', 'DOUBLE', 'BOOL', 'OPAQUE'];

function stripTibcoConfig(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'tibcoConfig' in parsed) {
      const { tibcoConfig: _removed, ...rest } = parsed as Record<string, unknown>;
      return JSON.stringify(rest, null, 2);
    }
    return raw;
  } catch {
    return raw;
  }
}

function parseTibcoTemplateJson(raw: string): ParsedTibcoTemplate {
  try {
    const parsed = JSON.parse(raw);
    const tags: ParsedTagRow[] = [];
    if (Array.isArray(parsed?.messages)) {
      parsed.messages.forEach((m: { tags?: unknown[] }, msgIndex: number) => {
        if (Array.isArray(m?.tags)) {
          m.tags.forEach((group: unknown, groupIndex: number) => {
            if (group && typeof group === 'object') {
              for (const [tagId, spec] of Object.entries(group as Record<string, { type?: string; value?: unknown }>)) {
                tags.push({
                  msgIndex,
                  groupIndex,
                  tagId,
                  type: String(spec?.type || 'STRING').toUpperCase(),
                  value: spec?.value == null ? '' : String(spec.value),
                });
              }
            }
          });
        }
      });
    }
    return {
      valid: true,
      tags,
    };
  } catch {
    return { valid: false, tags: [] };
  }
}

function updateTagInJson(
  raw: string,
  row: ParsedTagRow,
  patch: { tagId?: string; type?: string; value?: string }
): string {
  try {
    const parsed = JSON.parse(raw);
    const group = parsed?.messages?.[row.msgIndex]?.tags?.[row.groupIndex];
    if (!group || typeof group !== 'object') return raw;

    const nextTagId = (patch.tagId !== undefined ? patch.tagId : row.tagId).trim() || row.tagId;
    const nextSpec = {
      type: patch.type !== undefined ? patch.type : row.type,
      value: patch.value !== undefined ? patch.value : row.value,
    };

    if (nextTagId !== row.tagId) {
      // Preserve key order when renaming a tag
      const rebuilt: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(group)) {
        if (k === row.tagId) {
          rebuilt[nextTagId] = nextSpec;
        } else {
          rebuilt[k] = v;
        }
      }
      parsed.messages[row.msgIndex].tags[row.groupIndex] = rebuilt;
    } else {
      group[row.tagId] = nextSpec;
    }
    return JSON.stringify(parsed, null, 2);
  } catch {
    return raw;
  }
}

function removeTagFromJson(raw: string, row: ParsedTagRow): string {
  try {
    const parsed = JSON.parse(raw);
    const group = parsed?.messages?.[row.msgIndex]?.tags?.[row.groupIndex];
    if (!group || typeof group !== 'object') return raw;
    delete group[row.tagId];
    return JSON.stringify(parsed, null, 2);
  } catch {
    return raw;
  }
}

function addTagToJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) {
      parsed.messages = [{ tags: [{}] }];
    }
    if (!Array.isArray(parsed.messages[0].tags) || parsed.messages[0].tags.length === 0) {
      parsed.messages[0].tags = [{}];
    }
    const group = parsed.messages[0].tags[0];
    let candidate = 20000;
    while (Object.prototype.hasOwnProperty.call(group, String(candidate))) {
      candidate += 1;
    }
    group[String(candidate)] = { type: 'STRING', value: '' };
    return JSON.stringify(parsed, null, 2);
  } catch {
    return raw;
  }
}

interface TibcoTagsPreviewTableProps {
  configJson: string;
  onChangeJson: (nextJson: string) => void;
}

function TibcoTagsPreviewTable({ configJson, onChangeJson }: TibcoTagsPreviewTableProps) {
  if (!configJson.trim()) return null;
  const parsed = parseTibcoTemplateJson(configJson);

  if (!parsed.valid) {
    return (
      <div className="sei-alert sei-alert-error" style={{ marginTop: 10, fontSize: 12.5 }}>
        JSON inválido — verifique a sintaxe para visualizar as tags TIBCO.
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: 12,
        border: '1px solid #cbd5e1',
        borderRadius: 8,
        background: '#f8fafc',
        padding: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#003366' }}>
          <Tag size={14} />
          Tags TIBCO carregadas ({parsed.tags.length})
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="sei-btn sei-btn-secondary sei-btn-sm"
            style={{ padding: '2px 8px', fontSize: 11.5 }}
            onClick={() => onChangeJson(addTagToJson(configJson))}
          >
            <Plus size={12} />
            Adicionar Tag
          </button>
        </div>
      </div>

      {parsed.tags.length === 0 ? (
        <div style={{ fontSize: 12, color: '#64748b' }}>
          Nenhuma tag encontrada em <code>messages[].tags[]</code>. Clique em "Adicionar Tag" para incluir.
        </div>
      ) : (
        <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 6, background: '#fff' }}>
          <table className="sei-table" style={{ margin: 0, fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ width: 110 }}>Tag ID</th>
                <th style={{ width: 120 }}>Tipo</th>
                <th>Valor / Placeholder</th>
                <th style={{ width: 44, textAlign: 'center' }}>Ação</th>
              </tr>
            </thead>
            <tbody>
              {parsed.tags.map((row, idx) => (
                <tr key={`${row.msgIndex}-${row.groupIndex}-${row.tagId}-${idx}`}>
                  <td>
                    <input
                      className="sei-input"
                      style={{ padding: '4px 6px', fontSize: 12, fontFamily: 'monospace', fontWeight: 600 }}
                      value={row.tagId}
                      onChange={(e) => onChangeJson(updateTagInJson(configJson, row, { tagId: e.target.value }))}
                    />
                  </td>
                  <td>
                    <select
                      className="sei-select"
                      style={{ padding: '4px 6px', fontSize: 12 }}
                      value={TIBCO_TAG_TYPES.includes(row.type) ? row.type : 'STRING'}
                      onChange={(e) => onChangeJson(updateTagInJson(configJson, row, { type: e.target.value }))}
                    >
                      {TIBCO_TAG_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      className="sei-input"
                      style={{ padding: '4px 6px', fontSize: 12, fontFamily: 'monospace' }}
                      value={row.value}
                      onChange={(e) => onChangeJson(updateTagInJson(configJson, row, { value: e.target.value }))}
                      placeholder='Ex.: @MESSAGE@, @DATETIME@, @SEQ_NUM(counter)@'
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <button
                      type="button"
                      className="sei-btn sei-btn-secondary sei-btn-sm"
                      style={{ padding: '4px 6px', color: '#dc2626' }}
                      title={`Remover tag ${row.tagId}`}
                      onClick={() => onChangeJson(removeTagFromJson(configJson, row))}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function TibcoTemplatesSection() {
  const [templates, setTemplates] = useState<TibcoTemplateDto[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [importingBatch, setImportingBatch] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [configJson, setConfigJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<TibcoTemplateDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editConfigJson, setEditConfigJson] = useState('');
  const [editFileName, setEditFileName] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getTibcoTemplates();
      setTemplates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar templates TIBCO.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const handleFileUpload = (
    e: ChangeEvent<HTMLInputElement>,
    target: 'create' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = stripTibcoConfig(String(reader.result || ''));
      if (target === 'create') {
        setConfigJson(text);
        setFileName(file.name);
        if (!name.trim()) {
          setName(file.name.replace(/\.json$/i, ''));
        }
      } else {
        setEditConfigJson(text);
        setEditFileName(file.name);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const normalizedJson = stripTibcoConfig(configJson).trim();
    const parsed = parseTibcoTemplateJson(normalizedJson);
    if (!parsed.valid) {
      setError('O conteúdo do template não é um JSON válido.');
      return;
    }

    setSubmitting(true);
    try {
      await createTibcoTemplate({
        name: name.trim(),
        description: description.trim() || undefined,
        configJson: normalizedJson,
      });
      setName('');
      setDescription('');
      setConfigJson('');
      setFileName(null);
      setSuccess('Template TIBCO salvo com sucesso.');
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar template TIBCO.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (tpl: TibcoTemplateDto) => {
    setEditing(tpl);
    setEditName(tpl.name);
    setEditDescription(tpl.description || '');
    setEditConfigJson(tpl.configJson);
    setEditFileName(null);
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    const normalizedJson = stripTibcoConfig(editConfigJson).trim();
    if (!parseTibcoTemplateJson(normalizedJson).valid) {
      setEditError('O JSON informado não é válido.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateTibcoTemplate({
        id: editing.id,
        name: editName.trim(),
        description: editDescription.trim(),
        configJson: normalizedJson,
      });
      setEditing(null);
      setSuccess('Template TIBCO atualizado com sucesso.');
      await loadTemplates();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar template TIBCO.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (tpl: TibcoTemplateDto) => {
    if (!window.confirm(`Deseja realmente remover o template TIBCO "${tpl.name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteTibcoTemplate(tpl.id);
      setSuccess(`Template "${tpl.name}" removido com sucesso.`);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover template TIBCO.');
    }
  };

  const downloadJsonFile = (filename: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSingle = (tpl: TibcoTemplateDto) => {
    const safeName = tpl.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
    downloadJsonFile(`${safeName}.tibco-template.json`, {
      format: 'run-qa-tibco-templates',
      version: 1,
      exportedAt: new Date().toISOString(),
      templates: [
        {
          name: tpl.name,
          description: tpl.description || '',
          configJson: tpl.configJson,
        },
      ],
    });
  };

  const handleExportBatch = (onlySelected: boolean) => {
    const list = onlySelected ? templates.filter((t) => selectedIds[t.id]) : templates;
    if (list.length === 0) {
      setError('Nenhum template selecionado para exportar.');
      return;
    }
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`run-qa-tibco-templates-${dateStr}.json`, {
      format: 'run-qa-tibco-templates',
      version: 1,
      exportedAt: new Date().toISOString(),
      templates: list.map((t) => ({
        name: t.name,
        description: t.description || '',
        configJson: t.configJson,
      })),
    });
    setSuccess(`${list.length} template(s) TIBCO exportado(s) com sucesso.`);
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setSuccess(null);
    setImportingBatch(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const incoming: Array<{ name: string; description?: string; configJson: string }> = [];

      if (Array.isArray(parsed?.templates)) {
        for (const item of parsed.templates) {
          if (item?.name && item?.configJson) {
            const rawCfg =
              typeof item.configJson === 'string' ? item.configJson : JSON.stringify(item.configJson, null, 2);
            incoming.push({
              name: String(item.name).trim(),
              description: item.description ? String(item.description) : undefined,
              configJson: stripTibcoConfig(rawCfg),
            });
          }
        }
      } else if (parsed?.messages) {
        // Direct raw TIBCO messages/tags JSON file
        incoming.push({
          name: file.name.replace(/\.json$/i, ''),
          configJson: stripTibcoConfig(JSON.stringify(parsed, null, 2)),
        });
      }

      if (incoming.length === 0) {
        throw new Error('Arquivo JSON não contém templates TIBCO válidos.');
      }

      let importedCount = 0;
      const skipped: string[] = [];
      for (const item of incoming) {
        try {
          await createTibcoTemplate(item);
          importedCount++;
        } catch {
          skipped.push(item.name);
        }
      }

      await loadTemplates();
      setSuccess(
        `${importedCount} template(s) importado(s) com sucesso.` +
          (skipped.length > 0 ? ` Ignorados (já existentes/inválidos): ${skipped.join(', ')}.` : '')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar templates TIBCO.');
    } finally {
      setImportingBatch(false);
    }
  };

  const selectedCount = templates.filter((t) => selectedIds[t.id]).length;
  const allSelected = templates.length > 0 && selectedCount === templates.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const t of templates) next[t.id] = true;
      setSelectedIds(next);
    }
  };

  return (
    <>
      <section className="sei-card">
        <h1 className="sei-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Radio size={20} />
          Templates TIBCO Rendezvous
        </h1>
            <p className="sei-section-subtitle">
              Cadastre os arquivos JSON com o bloco <code>messages</code> e as tags TIBCO (ex.: UMDF, Indicadores). Ao carregar o JSON, todas as tags encontradas aparecem automaticamente para conferência e edição.
            </p>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Novo Template TIBCO</h2>
        </div>

        {error && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}
        {success && (
          <div className="sei-alert sei-alert-success" style={{ marginBottom: 14 }}>
            {success}
          </div>
        )}

        <form onSubmit={handleCreate}>
          <div className="sei-form-grid">
            <div className="sei-field">
              <label htmlFor="tibco-tpl-name">Nome do Template</label>
              <input
                id="tibco-tpl-name"
                className="sei-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: UMDF Trade / Indicador GPS"
                required
              />
            </div>

            <div className="sei-field">
              <label htmlFor="tibco-tpl-desc">Descrição (Opcional)</label>
              <input
                id="tibco-tpl-desc"
                className="sei-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Envio FIX tag 20000 para clearing"
              />
            </div>
          </div>

          <div className="sei-field" style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label htmlFor="tibco-tpl-json" style={{ margin: 0 }}>
                JSON de Mensagens e Tags TIBCO {fileName ? `(${fileName})` : ''}
              </label>
              <label className="sei-btn sei-btn-secondary sei-btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                <Upload size={14} />
                Carregar arquivo .json
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileUpload(e, 'create')}
                />
              </label>
            </div>
            <textarea
              id="tibco-tpl-json"
              className="sei-input"
              rows={7}
              style={{ fontFamily: 'monospace', fontSize: 12 }}
              value={configJson}
              onChange={(e) => setConfigJson(e.target.value)}
              placeholder='{"messages":[{"tags":[{"20000":{"type":"FIX","value":"@MESSAGE@"}}]}]}'
              required
            />

            <TibcoTagsPreviewTable configJson={configJson} onChangeJson={setConfigJson} />
          </div>

          <div style={{ marginTop: 14 }}>
            <button type="submit" className="sei-btn sei-btn-primary" disabled={submitting}>
              <Plus size={15} />
              {submitting ? 'Salvando...' : 'Salvar Template'}
            </button>
          </div>
        </form>
      </section>

      <section className="sei-card">
        <div
          className="sei-card-header"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}
        >
          <h2 className="sei-card-title">Templates Cadastrados ({templates.length})</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label className="sei-btn sei-btn-secondary sei-btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
              <Upload size={14} />
              {importingBatch ? 'Importando...' : 'Importar Backup'}
              <input
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                disabled={importingBatch}
                onChange={handleImportBackup}
              />
            </label>
            {selectedCount > 0 && (
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                onClick={() => handleExportBatch(true)}
              >
                <Download size={14} />
                Exportar Selecionados ({selectedCount})
              </button>
            )}
            <button
              type="button"
              className="sei-btn sei-btn-primary sei-btn-sm"
              disabled={templates.length === 0}
              onClick={() => handleExportBatch(false)}
            >
              <Download size={14} />
              Exportar Todos
            </button>
          </div>
        </div>

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th style={{ width: 34, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Selecionar todos os templates"
                  />
                </th>
                <th>Nome</th>
                <th>Descrição</th>
                <th>Tags Encontradas</th>
                <th>Criado por</th>
                <th>Atualizado em</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando templates...
                  </td>
                </tr>
              ) : templates.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhum template TIBCO cadastrado ainda.
                  </td>
                </tr>
              ) : (
                templates.map((tpl) => {
                  const info = parseTibcoTemplateJson(tpl.configJson);
                  return (
                    <tr key={tpl.id}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds[tpl.id])}
                          onChange={(e) =>
                            setSelectedIds((prev) => ({ ...prev, [tpl.id]: e.target.checked }))
                          }
                          aria-label={`Selecionar ${tpl.name}`}
                        />
                      </td>
                      <td style={{ fontWeight: 600 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <FileJson size={14} />
                          {tpl.name}
                        </span>
                      </td>
                      <td style={{ color: 'var(--muted)' }}>{tpl.description || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {info.tags.slice(0, 6).map((t, i) => (
                            <span
                              key={`${t.tagId}-${i}`}
                              style={{
                                fontSize: 11,
                                fontFamily: 'monospace',
                                background: '#eef2ff',
                                color: '#3730a3',
                                padding: '2px 6px',
                                borderRadius: 4,
                              }}
                              title={`${t.tagId} (${t.type}) = ${t.value}`}
                            >
                              {t.tagId}:{t.type}
                            </span>
                          ))}
                          {info.tags.length > 6 && (
                            <span style={{ fontSize: 11, color: '#64748b' }}>
                              +{info.tags.length - 6} tag(s)
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{tpl.createdBy || '—'}</td>
                      <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {new Date(tpl.updatedAt).toLocaleString('pt-BR')}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          ariaLabel={`Opções do template ${tpl.name}`}
                          items={[
                            {
                              label: 'Editar / Ver Tags',
                              icon: <Pencil size={14} />,
                              onClick: () => openEditModal(tpl),
                            },
                            {
                              label: 'Exportar JSON',
                              icon: <Download size={14} />,
                              onClick: () => handleExportSingle(tpl),
                            },
                            {
                              label: 'Remover',
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => handleDelete(tpl),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {editing && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 16,
          }}
          onClick={() => !savingEdit && setEditing(null)}
        >
          <div
            className="sei-card"
            style={{
              width: '100%',
              maxWidth: 780,
              maxHeight: '90vh',
              overflowY: 'auto',
              margin: 0,
              boxShadow: '0 20px 50px rgba(0,0,0,0.22)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="sei-card-title">Editar Template — {editing.name}</h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary"
                style={{ padding: '4px 8px' }}
                onClick={() => setEditing(null)}
                disabled={savingEdit}
                aria-label="Fechar"
              >
                <X size={15} />
              </button>
            </div>

            {editError && (
              <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit}>
              <div style={{ display: 'grid', gap: 12 }}>
                <div className="sei-form-grid">
                  <div className="sei-field">
                    <label htmlFor="edit-tpl-name">Nome do Template</label>
                    <input
                      id="edit-tpl-name"
                      className="sei-input"
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="sei-field">
                    <label htmlFor="edit-tpl-desc">Descrição</label>
                    <input
                      id="edit-tpl-desc"
                      className="sei-input"
                      type="text"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Opcional"
                    />
                  </div>
                </div>

                <div className="sei-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label htmlFor="edit-tpl-json" style={{ margin: 0 }}>
                      JSON de Mensagens e Tags TIBCO {editFileName ? `(novo arquivo: ${editFileName})` : ''}
                    </label>
                    <label className="sei-btn sei-btn-secondary sei-btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                      <Upload size={14} />
                      Subir novo .json
                      <input
                        type="file"
                        accept=".json,application/json"
                        style={{ display: 'none' }}
                        onChange={(e) => handleFileUpload(e, 'edit')}
                      />
                    </label>
                  </div>
                  <textarea
                    id="edit-tpl-json"
                    className="sei-input"
                    rows={6}
                    style={{ fontFamily: 'monospace', fontSize: 12 }}
                    value={editConfigJson}
                    onChange={(e) => setEditConfigJson(e.target.value)}
                    required
                  />

                  <TibcoTagsPreviewTable configJson={editConfigJson} onChangeJson={setEditConfigJson} />
                </div>
              </div>

              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary"
                  onClick={() => setEditing(null)}
                  disabled={savingEdit}
                >
                  Cancelar
                </button>
                <button type="submit" className="sei-btn sei-btn-primary" disabled={savingEdit}>
                  <Save size={15} />
                  {savingEdit ? 'Salvando...' : 'Salvar Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
