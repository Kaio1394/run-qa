import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, Radio, Save, X, XCircle } from 'lucide-react';
import {
  AgentApiDto,
  AgentDiscoverResponseDto,
  createAgentApi,
  discoverAgentApi,
  updateAgentApi,
} from '../api/client';

interface AgentSearchModalProps {
  isOpen: boolean;
  isAdmin: boolean;
  editingAgent: AgentApiDto | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AgentSearchModal({
  isOpen,
  isAdmin,
  editingAgent,
  onClose,
  onSaved,
}: AgentSearchModalProps) {
  const [url, setUrl] = useState('');
  const [port, setPort] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [probing, setProbing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [probeResult, setProbeResult] = useState<AgentDiscoverResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingAgent) {
      setUrl(editingAgent.url);
      setPort(editingAgent.port != null ? String(editingAgent.port) : '');
      setName(editingAgent.name);
      setDescription(editingAgent.description ?? '');
    } else {
      setUrl('');
      setPort('');
      setName('');
      setDescription('');
    }
    setProbeResult(null);
    setError(null);
  }, [isOpen, editingAgent]);

  if (!isOpen) return null;

  const parsePort = (): number | null => {
    const trimmed = port.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) ? parsed : null;
  };

  const handleDiscover = async () => {
    if (!url.trim()) {
      setError('Informe a URL da API Agente para pesquisar.');
      return;
    }
    setError(null);
    setProbing(true);
    setProbeResult(null);
    try {
      const result = await discoverAgentApi(url.trim(), parsePort());
      setProbeResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao testar conexão.');
    } finally {
      setProbing(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!name.trim() || !url.trim()) {
      setError('Nome e URL são obrigatórios.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      if (editingAgent) {
        await updateAgentApi({
          id: editingAgent.id,
          name: name.trim(),
          url: url.trim(),
          port: parsePort(),
          description: description.trim(),
        });
      } else {
        await createAgentApi({
          name: name.trim(),
          url: url.trim(),
          port: parsePort(),
          description: description.trim() || undefined,
          active: true,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar API Agente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="sei-modal-backdrop" role="dialog" aria-modal="true">
      <div className="sei-modal">
        <div className="sei-modal-header">
          <h3 className="sei-modal-title">
            {editingAgent ? 'Editar API Agente' : 'Pesquisar e Cadastrar API Agente'}
          </h3>
          <button
            type="button"
            className="sei-btn sei-btn-ghost-light sei-btn-sm"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="sei-modal-body">
            {error && <div className="sei-alert sei-alert-error">{error}</div>}

            <div className="sei-form-grid">
              <div className="sei-field">
                <label htmlFor="agent-url">URL do Agente</label>
                <input
                  id="agent-url"
                  className="sei-input"
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="http://192.168.0.10 ou https://agente.dominio"
                  required
                />
              </div>

              <div className="sei-field">
                <label htmlFor="agent-port">Porta (Opcional)</label>
                <input
                  id="agent-port"
                  className="sei-input"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  placeholder="Ex.: 8080"
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                className="sei-btn sei-btn-secondary"
                onClick={handleDiscover}
                disabled={probing}
              >
                <Radio size={15} />
                {probing ? 'Pesquisando...' : 'Pesquisar / Testar Conexão'}
              </button>
            </div>

            {probeResult && (
              <div
                className={`sei-alert ${probeResult.reachable ? 'sei-alert-success' : 'sei-alert-error'}`}
              >
                {probeResult.reachable ? (
                  <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <XCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {probeResult.reachable
                      ? `Agente acessível (HTTP ${probeResult.statusCode})`
                      : 'Agente inacessível'}
                  </div>
                  <div style={{ fontSize: 12.5 }}>{probeResult.message}</div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                    Endpoint testado: <code>{probeResult.resolvedUrl}</code>
                  </div>
                </div>
              </div>
            )}

            {isAdmin ? (
              <>
                <div className="sei-field">
                  <label htmlFor="agent-name">Nome da API Agente</label>
                  <input
                    id="agent-name"
                    className="sei-input"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Agente Homologação 01"
                    required
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="agent-desc">Descrição (Opcional)</label>
                  <textarea
                    id="agent-desc"
                    className="sei-textarea"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Observações sobre o servidor ou escopo de testes do agente"
                  />
                </div>
              </>
            ) : (
              <div className="sei-alert sei-alert-info">
                Seu perfil (<strong>COMMON</strong>) permite pesquisar e testar conectividade. O
                cadastro ou edição de APIs Agente é exclusivo para administradores.
              </div>
            )}
          </div>

          <div className="sei-modal-footer">
            <button type="button" className="sei-btn sei-btn-secondary" onClick={onClose}>
              Fechar
            </button>
            {isAdmin && (
              <button type="submit" className="sei-btn sei-btn-primary" disabled={saving}>
                <Save size={15} />
                {saving ? 'Salvando...' : editingAgent ? 'Salvar Alterações' : 'Salvar Agente'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
