import { supabase } from './supabase.js';
import { clearDB, getProfileForUser, initDB } from './storage.js';

function requireSupabase() {
  if (!supabase) {
    throw new Error('A conexão segura com o Supabase não está configurada.');
  }
  return supabase;
}

async function mensagemErroFuncao(error) {
  let mensagem = error?.message || 'Não foi possível concluir a operação.';
  try {
    const resposta = await error?.context?.json();
    if (resposta?.error) mensagem = resposta.error;
  } catch {
    // Mantém a mensagem original.
  }
  return mensagem;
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
    { body: { password } }
  );

  if (error) throw new Error(await mensagemErroFuncao(error));
  if (!data?.success) {
    throw new Error(data?.error || 'Não foi possível concluir o primeiro acesso.');
  }
  return data;
}

async function consultarAcessoGlobal() {
  const client = requireSupabase();
  const { data, error } = await client.functions.invoke('platform-admin', {
    body: { action: 'status' },
  });

  if (error) {
    throw new Error(
      `Não foi possível validar o acesso global da RFN: ${await mensagemErroFuncao(error)}`
    );
  }

  return data?.isPlatformAdmin === true;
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

  localStorage.setItem('ponto.companyId', profile.companyId);

  // Nenhum dado da empresa é carregado antes da senha inicial.
  if (profile.requiresPasswordSetup === true) {
    clearDB();
    localStorage.setItem('ponto.companyId', profile.companyId);
    return { ...profile, isPlatformAdmin: false };
  }

  await initDB();
  const isPlatformAdmin = await consultarAcessoGlobal();

  return { ...profile, isPlatformAdmin };
}

export async function signInWithEmail(email, password) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) throw new Error('E-mail ou senha incorretos.');
  if (!data.user) throw new Error('Não foi possível identificar o usuário autenticado.');
  return loadAuthenticatedProfile(data.user.id);
}

// Mantida para compatibilidade com chamadas antigas. Não cria contas.
export async function signUpWithInvite(email, password) {
  const client = requireSupabase();
  validarSenha(password);

  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) {
    throw new Error(
      'Abra primeiro o convite recebido no seu e-mail. Depois defina sua senha.'
    );
  }

  const emailAutenticado = (authData.user.email || '').toLowerCase();
  const emailInformado = email.trim().toLowerCase();
  if (emailAutenticado !== emailInformado) {
    throw new Error('O e-mail autenticado não corresponde ao e-mail do convite.');
  }

  await concluirPrimeiroAcesso(password);
  const profile = await loadAuthenticatedProfile(authData.user.id);
  return { profile, confirmationRequired: false };
}

export async function requestPasswordReset(email) {
  const client = requireSupabase();
  const { error } = await client.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo: `${window.location.origin}${window.location.pathname}` }
  );
  if (error) throw new Error(error.message);
}

export async function updatePassword(password) {
  validarSenha(password);
  const client = requireSupabase();

  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) {
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('requires_password_setup')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Não foi possível verificar o perfil: ${profileError.message}`);
  }
  if (!profile) throw new Error('Perfil não encontrado.');

  if (profile.requires_password_setup === true) {
    await concluirPrimeiroAcesso(password);
    return;
  }

  const { error } = await client.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  if (supabase) {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(`Não foi possível encerrar a sessão: ${error.message}`);
    }
  }
  localStorage.removeItem('ponto.companyId');
  clearDB();
}
