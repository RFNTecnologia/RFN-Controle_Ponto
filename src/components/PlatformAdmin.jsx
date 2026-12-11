import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../data/supabase.js';
import Admin from './Admin.jsx';

const FORM_INICIAL = {
  legal_name: '',
  cnpj: '',
  city: '',
  state: 'BA',
  time_zone: 'America/Bahia',
  owner_full_name: '',
  owner_email: '',
  owner_cpf: '',
  owner_phone: '',
};

async function mensagemDaFuncao(error) {
  let message = error?.message || 'Não foi possível concluir a operação.';
  try {
    const result = await error?.context?.json();
    if (result?.error) message = result.error;
  } catch {
    // Mantém a mensagem padrão.
  }
  return message;
}

export default function PlatformAdmin({ user, onLogout }) {
  const [aba, setAba] = useState('empresas');
  const [empresas, setEmpresas] = useState([]);
  const [form, setForm] = useState(FORM_INICIAL);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');

  const carregarEmpresas = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const { data, error } = await supabase.functions.invoke('platform-admin', {
        body: { action: 'list_companies' },
      });
      if (error) throw new Error(await mensagemDaFuncao(error));
      if (!data?.success) throw new Error(data?.error || 'Não foi possível listar as empresas.');
      setEmpresas(Array.isArray(data.companies) ? data.companies : []);
    } catch (error) {
      setErro(error.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (aba === 'empresas') carregarEmpresas();
  }, [aba, carregarEmpresas]);

  const alterar = (campo, valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }));
  };

  const cadastrarEmpresa = async (event) => {
    event.preventDefault();
    setErro('');
    setMensagem('');
    setSalvando(true);

    try {
      const body = {
        action: 'create_company',
        company: {
          legal_name: form.legal_name,
          cnpj: form.cnpj,
          city: form.city,
          state: form.state,
          time_zone: form.time_zone,
        },
        owner: {
          full_name: form.owner_full_name,
          email: form.owner_email,
          cpf: form.owner_cpf,
          phone: form.owner_phone,
        },
      };

      const { data, error } = await supabase.functions.invoke('platform-admin', { body });
      if (error) throw new Error(await mensagemDaFuncao(error));
      if (!data?.success) throw new Error(data?.error || 'Não foi possível cadastrar a empresa.');

      setMensagem(`Empresa ${data.company.legal_name} criada. Convite enviado para ${data.owner.email}.`);
      setForm(FORM_INICIAL);
      setAba('empresas');
      await carregarEmpresas();
    } catch (error) {
      setErro(error.message);
    } finally {
      setSalvando(false);
    }
  };

  if (aba === 'minha-empresa') {
    return (
      <div>
        <div className="admin-header" style={{ padding: '12px 20px' }}>
          <strong>Administração global RFN</strong>
          <button className="btn-secondary" onClick={() => setAba('empresas')}>Voltar às empresas</button>
        </div>
        <Admin onLogout={onLogout} />
      </div>
    );
  }

  return (
    <div className="admin-container">
      <div className="admin-header">
        <div>
          <h2>RFN Tecnologia — Administração Global</h2>
          <p style={{ margin: 0 }}>Administrador global: {user?.nome || user?.email || 'RFN Tecnologia'}</p>
        </div>
        <div className="admin-header-actions">
          {user?.role === 'owner' && (
            <button className="btn-secondary" onClick={() => setAba('minha-empresa')}>
              Administrar empresa RFN
            </button>
          )}
          <button className="btn-logout-admin" onClick={onLogout}>Sair</button>
        </div>
      </div>

      <div className="admin-tabs">
        <button className={`tab ${aba === 'empresas' ? 'active' : ''}`} onClick={() => setAba('empresas')}>
          🏢 Empresas cadastradas
        </button>
        <button className={`tab ${aba === 'nova' ? 'active' : ''}`} onClick={() => { setAba('nova'); setErro(''); setMensagem(''); }}>
          + Nova empresa
        </button>
      </div>

      {erro && <div className="error-msg" role="alert">{erro}</div>}
      {mensagem && <div className="success-msg" role="status">{mensagem}</div>}

      {aba === 'empresas' && (
        <div className="tab-content">
          <div className="section-header">
            <h3>Empresas ({empresas.length})</h3>
            <button className="btn-primary" onClick={() => setAba('nova')}>+ Cadastrar empresa</button>
          </div>

          {carregando ? <p>Carregando empresas...</p> : empresas.length === 0 ? (
            <p className="text-muted">Nenhuma empresa cadastrada.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Empresa</th><th>CNPJ</th><th>Localidade</th><th>Proprietário</th><th>Usuários ativos</th><th>Cadastro</th>
                  </tr>
                </thead>
                <tbody>
                  {empresas.map((empresa) => (
                    <tr key={empresa.id}>
                      <td><strong>{empresa.legal_name}</strong></td>
                      <td>{empresa.cnpj || '—'}</td>
                      <td>{empresa.city}/{empresa.state}</td>
                      <td>{empresa.owner_name || 'Não informado'}<br /><small>{empresa.owner_email || ''}</small></td>
                      <td>{empresa.active_users} / {empresa.total_users}</td>
                      <td>{empresa.created_at ? new Date(empresa.created_at).toLocaleDateString('pt-BR') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {aba === 'nova' && (
        <div className="tab-content">
          <h3>Cadastrar nova empresa cliente</h3>
          <p className="text-muted">A empresa será criada isoladamente no banco central. O proprietário receberá um convite para configurar a senha e acessar o PontoFácil.</p>

          <form onSubmit={cadastrarEmpresa} className="config-form">
            <h4>Dados da empresa</h4>
            <div className="form-row">
              <div className="form-group">
                <label>Razão social / Nome da empresa *</label>
                <input value={form.legal_name} onChange={(e) => alterar('legal_name', e.target.value)} required maxLength={180} />
              </div>
              <div className="form-group">
                <label>CNPJ</label>
                <input value={form.cnpj} onChange={(e) => alterar('cnpj', e.target.value)} placeholder="00.000.000/0000-00" maxLength={18} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Cidade *</label>
                <input value={form.city} onChange={(e) => alterar('city', e.target.value)} required maxLength={100} />
              </div>
              <div className="form-group">
                <label>UF *</label>
                <input value={form.state} onChange={(e) => alterar('state', e.target.value.toUpperCase())} required maxLength={2} minLength={2} />
              </div>
            </div>

            <h4>Proprietário da empresa</h4>
            <div className="form-row">
              <div className="form-group">
                <label>Nome completo *</label>
                <input value={form.owner_full_name} onChange={(e) => alterar('owner_full_name', e.target.value)} required maxLength={140} />
              </div>
              <div className="form-group">
                <label>E-mail para convite *</label>
                <input type="email" value={form.owner_email} onChange={(e) => alterar('owner_email', e.target.value)} required maxLength={254} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>CPF</label>
                <input value={form.owner_cpf} onChange={(e) => alterar('owner_cpf', e.target.value)} maxLength={14} />
              </div>
              <div className="form-group">
                <label>Telefone</label>
                <input value={form.owner_phone} onChange={(e) => alterar('owner_phone', e.target.value)} maxLength={30} />
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setAba('empresas')} disabled={salvando}>Cancelar</button>
              <button type="submit" className="btn-primary" disabled={salvando}>
                {salvando ? 'Cadastrando e enviando convite...' : 'Cadastrar empresa e enviar convite'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
