
import { supabase } from './supabase.js';
import { clearDB, getProfileForUser, initDB } from './storage.js';

function requireSupabase() {
  if (!supabase) {
    throw new Error('A conexão segura com o Supabase não está configurada.');
  }

  return supabase;
}

function validarSenha(password) {
  if (
    typeof password !== 'string' ||
    password.length < 12 ||
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    throw new Error(
      'A senha deve ter pelo menos 12 caracteres, incluindo letra maiúscula, minúscula, número e símbolo.'
    );
  }
}

async function concluirPrimeiroAcesso(password) {
  const client = requireSupabase();

  const { data, error } = await client.functions.invoke(
    'complete-employee-setup',
    {
      body: { password },
    }
  );

  if (error) {
    let mensagem = error.message;

    try {
      const resposta = await error.context?.json();

      if (resposta?.error) {
        mensagem = resposta.error;
      }
    } catch {
      // Mantém a mensagem original.
    }

    throw new Error(mensagem);
  }

  if (!data?.success) {
    throw new Error(
      data?.error || 'Não foi possível concluir o primeiro acesso.'
    );
  }

  return data;
}

export async function loadAuthenticatedProfile(userId) {
  requireSupabase();

  const profile = await getProfileForUser(userId);

  if (!profile || profile.ativo !== true) {
    await signOut();

    throw new Error(
      'Este usuário não possui um perfil ativo. Fale com o administrador.'
    );
  }

  // Primeiro acesso: não carrega os dados da empresa
  // antes da configuração obrigatória da senha.
  if (profile.requiresPasswordSetup === true) {
    clearDB();

    localStorage.setItem(
      'ponto.companyId',
      profile.companyId
    );

    return profile;
  }

  localStorage.setItem(
    'ponto.companyId',
    profile.companyId
  );

  await initDB();

  return profile;
}

export async function signInWithEmail(email, password) {
  const client = requireSupabase();

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) {
    throw new Error('E-mail ou senha incorretos.');
  }

  if (!data.user) {
    throw new Error('Não foi possível identificar o usuário autenticado.');
  }

  return loadAuthenticatedProfile(data.user.id);
}

// Mantida para compatibilidade com chamadas antigas.
// A conta não é criada pelo aplicativo: ela precisa vir de um convite.
export async function signUpWithInvite(email, password) {
  const client = requireSupabase();

  validarSenha(password);

  const { data: authData, error: authError } =
    await client.auth.getUser();

  if (authError || !authData.user) {
    throw new Error(
      'Abra primeiro o convite recebido no seu e-mail. Depois defina sua senha.'
    );
  }

  const emailAutenticado = (
    authData.user.email || ''
  ).toLowerCase();

  const emailInformado = email.trim().toLowerCase();

  if (emailAutenticado !== emailInformado) {
    throw new Error(
      'O e-mail autenticado não corresponde ao e-mail do convite.'
    );
  }

  await concluirPrimeiroAcesso(password);

  const profile = await loadAuthenticatedProfile(
    authData.user.id
  );

  return {
    profile,
    confirmationRequired: false,
  };
}

export async function requestPasswordReset(email) {
  const client = requireSupabase();

  const { error } = await client.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    {
      redirectTo: `${window.location.origin}${window.location.pathname}`,
    }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function updatePassword(password) {
  validarSenha(password);

  const client = requireSupabase();

  const {
    data: authData,
    error: authError,
  } = await client.auth.getUser();

  if (authError || !authData.user) {
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('requires_password_setup')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Não foi possível verificar o perfil: ${profileError.message}`
    );
  }

  if (!profile) {
    throw new Error('Perfil não encontrado.');
  }

  if (profile.requires_password_setup === true) {
    await concluirPrimeiroAcesso(password);
    return;
  }

  const { error } = await client.auth.updateUser({
    password,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function signOut() {
  if (supabase) {
    const { error } = await supabase.auth.signOut();

    if (error) {
      throw new Error(
        `Não foi possível encerrar a sessão: ${error.message}`
      );
    }
  }

  localStorage.removeItem('ponto.companyId');
  clearDB();
}
