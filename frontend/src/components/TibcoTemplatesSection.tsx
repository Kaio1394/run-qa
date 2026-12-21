import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { FileJson, Pencil, Plus, Radio, Save, Trash2, Upload, X } from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  createTibcoTemplate,
  deleteTibcoTemplate,
  getTibcoTemplates,
  TibcoTemplateDto,
  updateTibcoTemplate,
} from '../api/client';

function summarizeConfigJson(raw: string): {
  valid: boolean;
  daemon: string;
  network: string;
  service: string;
  tagCount: number;
} {
  try {
    const parsed = JSON.parse(raw);
    const cfg = parsed?.tibcoConfig || {};
    let tagCount = 0;
    if (Array.isArray(parsed?.messages)) {
      for (const m of parsed.messages) {
        if (Array.isArray(m?.tags)) {
          for (const g of m.tags) {
            if (g && typeof g === 'object') {
              tagCount += Object.keys(g).length;
            }
          }
        }
      }
    }
    return {
      valid: true,
      daemon: String(cfg.daemon || '—'),
      network: String(cfg.network || '—'),
      service: String(cfg.service || '—'),
      tagCount,
    };
  } catch {
    return { valid: false, daemon: '—', network: '—', service: '—', tagCount: 0 };
  }
}

export function TibcoTemplatesSection() {
  const [templates, setTemplates] = useState<TibcoTemplateDto[]>([]);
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
      const text = String(reader.result || '');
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

    const summary = summarizeConfigJson(configJson);
    if (!summary.valid) {
      setError('O conteúdo do template não é um JSON válido.');
      return;
    }

    setSubmitting(true);
    try {
      await createTibcoTemplate({
        name: name.trim(),
        description: description.trim() || undefined,
        configJson: configJson.trim(),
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

    if (!summarizeConfigJson(editConfigJson).valid) {
      setEditError('O JSON informado não é válido.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateTibcoTemplate({
        id: editing.id,
        name: editName.trim(),
        description: editDescription.trim(),
        configJson: editConfigJson.trim(),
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

  const createPreview = configJson.trim() ? summarizeConfigJson(configJson) : null;

  return (
    <>
      <section className="sei-card">
        <h1 className="sei-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Radio size={20} />
          Templates TIBCO Rendezvous
        </h1>
        <p className="sei-section-subtitle">
          Cadastre os arquivos JSON de configuração das tags TIBCO (ex.: UMDF, Indicadores) para reutilizar diretamente no nó TIBCO do editor de Fluxos.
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
                Config JSON das Tags TIBCO {fileName ? `(${fileName})` : ''}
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
              rows={8}
              style={{ fontFamily: 'monospace', fontSize: 12 }}
              value={configJson}
              onChange={(e) => setConfigJson(e.target.value)}
              placeholder='{"tibcoConfig":{"daemon":"...","network":"...","service":"..."},"messages":[{"tags":[{"20000":{"type":"FIX","value":"@MESSAGE@"}}]}]}'
              required
            />
            {createPreview && (
              <div style={{ marginTop: 6, fontSize: 12, color: createPreview.valid ? '#15803d' : '#b91c1c' }}>
                {createPreview.valid
                  ? `JSON válido • ${createPreview.tagCount} tag(s) • daemon: ${createPreview.daemon} | network: ${createPreview.network} | service: ${createPreview.service}`
                  : 'JSON inválido — verifique a sintaxe.'}
              </div>
            )}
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
        <div className="sei-card-header">
          <h2 className="sei-card-title">Templates Cadastrados ({templates.length})</h2>
        </div>

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Descrição</th>
                <th>Tags / Config</th>
                <th>Criado por</th>
                <th>Atualizado em</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando templates...
                  </td>
                </tr>
              ) : templates.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhum template TIBCO cadastrado ainda.
                  </td>
                </tr>
              ) : (
                templates.map((tpl) => {
                  const info = summarizeConfigJson(tpl.configJson);
                  return (
                    <tr key={tpl.id}>
                      <td style={{ fontWeight: 600 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <FileJson size={14} />
                          {tpl.name}
                        </span>
                      </td>
                      <td style={{ color: 'var(--muted)' }}>{tpl.description || '—'}</td>
                      <td style={{ fontSize: 12 }}>
                        <strong>{info.tagCount}</strong> tag(s) • <code>{info.daemon}</code>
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
                              label: 'Editar / Trocar JSON',
                              icon: <Pencil size={14} />,
                              onClick: () => openEditModal(tpl),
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
            style={{ width: '100%', maxWidth: 680, margin: 0, boxShadow: '0 20px 50px rgba(0,0,0,0.22)' }}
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

                <div className="sei-field">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label htmlFor="edit-tpl-json" style={{ margin: 0 }}>
                      Config JSON {editFileName ? `(novo arquivo: ${editFileName})` : ''}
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
                    rows={10}
                    style={{ fontFamily: 'monospace', fontSize: 12 }}
                    value={editConfigJson}
                    onChange={(e) => setEditConfigJson(e.target.value)}
                    required
                  />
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
