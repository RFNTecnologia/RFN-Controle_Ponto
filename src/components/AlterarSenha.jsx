
import React, { useState } from 'react';
import { updatePassword } from '../data/auth.js';

export default function AlterarSenha({
  onDone,
  onCancel,
  obrigatorio = false,
}) {
  const [senha, setSenha] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const [carregando, setCarregando] = useState(false);

  const handle = async (e) => {
    e.preventDefault();

    setMsg('');

    if (senha.length < 12) {
      setMsg('A senha deve ter pelo menos 12 caracteres.');
      return;
    }

    if (
      !/[a-z]/.test(senha) ||
      !/[A-Z]/.test(senha) ||
      !/[0-9]/.test(senha) ||
      !/[^A-Za-z0-9]/.test(senha)
    ) {
      setMsg(
        'Use letras maiúsculas, minúsculas, números e símbolos.'
      );
      return;
    }

    if (senha !== confirm) {
      setMsg('As senhas não coincidem.');
      return;
    }

    setCarregando(true);

    try {
      await updatePassword(senha);

      setMsg('Senha configurada com sucesso.');

      // O App recarrega o perfil e confirma que
      // requires_password_setup foi atualizado.
      if (onDone) {
        await onDone();
      }
    } catch (error) {
      setMsg(error.message || 'Não foi possível alterar a senha.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="placeholder-page">
      <h2>
        {obrigatorio
          ? '🔐 Configurar primeiro acesso'
          : '🔒 Alterar Senha'}
      </h2>

      <div className="card">
        {obrigatorio && (
          <p>
            Para acessar o PontoFácil, configure sua senha pessoal.
            Esta etapa é obrigatória.
          </p>
        )}

        {!obrigatorio && (
          <p>
            Informe uma nova senha para sua conta.
          </p>
        )}

        {msg && (
          <div
            className={
              msg.includes('sucesso')
                ? 'success-msg'
                : 'error-msg'
            }
            role="status"
          >
            {msg}
          </div>
        )}

        <form onSubmit={handle}>
          <div className="form-group">
            <label htmlFor="nova-senha">
              Nova senha *
            </label>

            <input
              id="nova-senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
              disabled={carregando}
            />
          </div>

          <div className="form-group">
            <label htmlFor="confirmar-senha">
              Confirmar nova senha *
            </label>

            <input
              id="confirmar-senha"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={12}
              autoComplete="new-password"
              disabled={carregando}
            />
          </div>

          <p>
            A senha precisa ter pelo menos 12 caracteres,
            incluindo maiúscula, minúscula, número e símbolo.
          </p>

          <div className="modal-actions">
            {!obrigatorio && (
              <button
                type="button"
                className="btn-secondary"
                onClick={onCancel}
                disabled={carregando}
              >
                Cancelar
              </button>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={carregando}
            >
              {carregando
                ? 'Salvando...'
                : obrigatorio
                  ? 'Concluir primeiro acesso'
                  : 'Alterar senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
