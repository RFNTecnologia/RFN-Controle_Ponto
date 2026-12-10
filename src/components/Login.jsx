
import React, { useState } from 'react';
import {
  requestPasswordReset,
  signInWithEmail,
} from '../data/auth.js';
import { LOGO_URL } from '../data/branding.js';

export default function Login({ onLogin }) {
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const [recuperar, setRecuperar] = useState(false);
  const [recLogin, setRecLogin] = useState('');
  const [recMsg, setRecMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();

    setErro('');
    setCarregando(true);

    try {
      const emp = await signInWithEmail(login, senha);
      onLogin(emp);
    } catch (error) {
      setErro(error.message || 'Não foi possível entrar.');
    } finally {
      setCarregando(false);
    }
  };

  const handleRecuperar = async (e) => {
    e.preventDefault();

    setRecMsg('');
    setCarregando(true);

    try {
      await requestPasswordReset(recLogin);

      setRecMsg(
        'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.'
      );
    } catch (error) {
      setRecMsg(error.message || 'Não foi possível enviar o link.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-brand">
        <div className="login-brand-content">
          <div className="login-logo">
            <img src={LOGO_URL} alt="RFN Tecnologia" />
          </div>

          <h1 className="login-title">
            RFNTecnologia
          </h1>

          <p className="login-tagline">
            @ Desenvolvimento &amp; Soluções para Software @
          </p>

          <p className="login-subtitle">
            ⏱️ PontoFácil - Sistema de Controle de Ponto
          </p>
        </div>
      </div>

      <div className="login-form-side">
        <div className="login-form-wrapper">
          <div className="login-form-header">
            <h2>
              {recuperar
                ? 'Recuperar senha'
                : 'Bem-vindo de volta'}
            </h2>

            <p>
              {recuperar
                ? 'Enviaremos um link seguro para o seu e-mail.'
                : 'Entre com suas credenciais para acessar o sistema.'}
            </p>
          </div>

          {!recuperar && (
            <form
              onSubmit={handleSubmit}
              className="login-form"
            >
              {erro && (
                <div className="login-error">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>

                  <span>{erro}</span>
                </div>
              )}

              <div className="login-field">
                <label htmlFor="login">
                  E-mail
                </label>

                <div className="login-input-wrapper">
                  <svg
                    className="login-input-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>

                  <input
                    id="login"
                    type="email"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder="nome@empresa.com"
                    required
                    autoFocus
                    autoComplete="username"
                    disabled={carregando}
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="senha">
                  Senha
                </label>

                <div className="login-input-wrapper">
                  <svg
                    className="login-input-icon"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>

                  <input
                    id="senha"
                    type="password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="••••••••"
                    required
                    autoComplete="current-password"
                    disabled={carregando}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="login-submit"
                disabled={carregando}
              >
                {carregando ? (
                  <>
                    <span className="login-spinner" />
                    Entrando...
                  </>
                ) : (
                  <>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                      <polyline points="10 17 15 12 10 7" />
                      <line x1="15" y1="12" x2="3" y2="12" />
                    </svg>

                    Entrar no sistema
                  </>
                )}
              </button>

              <button
                type="button"
                className="login-forgot"
                onClick={() => {
                  setRecuperar(true);
                  setRecLogin(login);
                  setRecMsg('');
                  setErro('');
                }}
              >
                Esqueci minha senha
              </button>

              <p>
                Primeiro acesso? Abra o link de convite enviado
                pelo administrador ao seu e-mail. Não é necessário
                criar uma conta manualmente.
              </p>
            </form>
          )}

          {recuperar && (
            <form
              onSubmit={handleRecuperar}
              className="login-form login-recover"
            >
              {recMsg && (
                <div
                  className={`login-message ${recMsg.startsWith('Se o e-mail')
                      ? 'ok'
                      : 'error'
                    }`}
                  role="status"
                >
                  <span>{recMsg}</span>
                </div>
              )}

              <div className="login-field">
                <label htmlFor="rec-login">
                  E-mail
                </label>

                <div className="login-input-wrapper">
                  <input
                    id="rec-login"
                    type="email"
                    value={recLogin}
                    onChange={(e) => setRecLogin(e.target.value)}
                    placeholder="nome@empresa.com"
                    required
                    autoFocus
                    disabled={carregando}
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setRecuperar(false);
                    setRecMsg('');
                  }}
                  disabled={carregando}
                >
                  Voltar
                </button>

                <button
                  type="submit"
                  className="btn-primary"
                  disabled={carregando}
                >
                  {carregando ? 'Enviando...' : 'Enviar link'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
