
import React, { useState, useEffect } from 'react';

import {
  loadAuthenticatedProfile,
  signOut,
} from './data/auth.js';

import { clearDB } from './data/storage.js';
import { supabase } from './data/supabase.js';

import Login from './components/Login.jsx';
import ColaboradorDashboard from './components/ColaboradorDashboard.jsx';
import Admin from './components/Admin.jsx';
import AlterarSenha from './components/AlterarSenha.jsx';

function limparUrlAutenticacao() {
  try {
    const url = new URL(window.location.href);

    [
      'code',
      'type',
      'token_hash',
      'error',
      'error_code',
      'error_description',
    ].forEach((parametro) => {
      url.searchParams.delete(parametro);
    });

    url.hash = '';

    window.history.replaceState(
      {},
      document.title,
      `${url.pathname}${url.search}`
    );
  } catch (error) {
    console.warn(
      'Não foi possível limpar os parâmetros de autenticação:',
      error
    );
  }
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [erro, setErro] = useState('');

  const [recuperacaoSenha, setRecuperacaoSenha] = useState(
    window.location.hash.includes('type=recovery') ||
    new URLSearchParams(window.location.search).get('type') === 'recovery'
  );

  useEffect(() => {
    let ativo = true;

    clearDB();

    if (!supabase) {
      setErro(
        'A conexão com o Supabase não foi configurada para este endereço.'
      );

      setReady(true);

      return () => {
        ativo = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecuperacaoSenha(true);
      }

      if (event === 'SIGNED_OUT') {
        setUser(null);
        setRecuperacaoSenha(false);
        clearDB();
      }
    });

    supabase.auth.getSession()
      .then(async ({ data, error }) => {
        if (error) {
          throw error;
        }

        if (data.session) {
          const profile = await loadAuthenticatedProfile(
            data.session.user.id
          );

          if (ativo) {
            setUser(profile);
          }
        } else {
          clearDB();

          if (ativo) {
            setUser(null);
          }
        }
      })
      .catch((error) => {
        if (ativo) {
          setErro(
            error.message ||
            'Não foi possível iniciar a sessão.'
          );
        }
      })
      .finally(() => {
        if (ativo) {
          setReady(true);
        }
      });

    return () => {
      ativo = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleLogin = (emp) => {
    setErro('');
    setUser(emp);
  };

  const handleLogout = async () => {
    try {
      await signOut();

      setUser(null);
      setRecuperacaoSenha(false);
      setErro('');
    } catch (error) {
      setErro(error.message);
    }
  };

  const handleSenhaConcluida = async () => {
    if (!supabase) {
      throw new Error('Conexão com o Supabase indisponível.');
    }

    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
      throw new Error(
        'Sua sessão expirou. Abra novamente o convite ou entre no sistema.'
      );
    }

    // Busca novamente o perfil oficial no banco.
    // A tela só será liberada se a flag estiver desativada.
    const profile = await loadAuthenticatedProfile(authUser.id);

    if (profile.requiresPasswordSetup === true) {
      throw new Error(
        'A configuração inicial ainda não foi confirmada pelo servidor. Tente novamente.'
      );
    }

    limparUrlAutenticacao();

    setUser(profile);
    setRecuperacaoSenha(false);
    setErro('');
  };

  const handleCancelarRecuperacao = () => {
    limparUrlAutenticacao();
    setRecuperacaoSenha(false);
  };

  if (!ready) {
    return (
      <div className="loading-page">
        <div className="loading-spinner" />
        <p>Carregando...</p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="loading-page">
        <p className="error-msg">{erro}</p>

        <button
          className="btn-primary"
          onClick={() => window.location.reload()}
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  // Primeiro acesso obrigatório: não permite entrar no painel
  // nem cancelar a configuração da senha.
  if (user?.requiresPasswordSetup === true) {
    return (
      <AlterarSenha
        obrigatorio
        onDone={handleSenhaConcluida}
      />
    );
  }

  // Recuperação de senha de uma conta já configurada.
  if (recuperacaoSenha) {
    return (
      <AlterarSenha
        onDone={handleSenhaConcluida}
        onCancel={handleCancelarRecuperacao}
      />
    );
  }

  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  // Administradores e RH seguem para o painel administrativo.
  if (user.admin) {
    return <Admin onLogout={handleLogout} />;
  }

  return (
    <ColaboradorDashboard
      emp={user}
      onLogout={handleLogout}
    />
  );
}
