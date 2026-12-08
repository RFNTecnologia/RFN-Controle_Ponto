
import { supabase } from './supabase.js';

export const CONFIG = {
  empresa: 'RFNTecnologia',
  entrada: '08:00',
  saida: '18:00',
  inicioAlmoco: '12:00',
  fimAlmoco: '13:30',
  diasSemana: [1, 2, 3, 4, 5],
  toleranciaMinutos: 10,
  jornadaDiariaMinutos: 480,
  maxHorasExtras: 120,
};

export const FERIADOS_FIXOS = [
  { nome: 'Confraternização Universal', data: '01-01' },
  { nome: 'Carnaval (Segunda)', data: '02-12' },
  { nome: 'Carnaval (Terça)', data: '02-13' },
  { nome: 'Quarta-feira de Cinzas', data: '02-14' },
  { nome: 'Sexta-feira Santa', data: '03-29' },
  { nome: 'Tiradentes', data: '04-21' },
  { nome: 'Dia do Trabalhador', data: '05-01' },
  { nome: 'Corpus Christi', data: '05-30' },
  { nome: 'Independência do Brasil', data: '09-07' },
  { nome: 'Nossa Senhora Aparecida', data: '10-12' },
  { nome: 'Finados', data: '11-02' },
  { nome: 'Proclamação da República', data: '11-15' },
  { nome: 'Natal', data: '12-25' },
];

const CONFIG_KEY_PREFIX = 'ponto.config.';
const LEGACY_CONFIG_KEY = 'ponto.config';

function obterChaveLocal(companyId) {
  return `${CONFIG_KEY_PREFIX}${companyId}`;
}

async function obterEmpresaAutenticada() {
  if (!supabase) {
    throw new Error('A conexão com o Supabase não está configurada.');
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new Error('Sessão inválida. Entre novamente.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('company_id, active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Não foi possível identificar a empresa: ${profileError.message}`
    );
  }

  if (!profile || !profile.active || !profile.company_id) {
    throw new Error('Usuário sem empresa ativa vinculada.');
  }

  localStorage.setItem('ponto.companyId', profile.company_id);

  return {
    user,
    companyId: profile.company_id,
  };
}

export function getConfig() {
  try {
    const companyId = localStorage.getItem('ponto.companyId');

    if (!companyId) {
      return { ...CONFIG };
    }

    const salvo = localStorage.getItem(obterChaveLocal(companyId));

    if (salvo) {
      return {
        ...CONFIG,
        ...JSON.parse(salvo),
      };
    }
  } catch (error) {
    console.warn('Não foi possível carregar a configuração local:', error);
  }

  return { ...CONFIG };
}

export async function loadRemoteConfig() {
  const { companyId } = await obterEmpresaAutenticada();

  const { data: settings, error: settingsError } = await supabase
    .from('company_settings')
    .select('data')
    .eq('company_id', companyId)
    .maybeSingle();

  if (settingsError) {
    throw new Error(
      `Não foi possível carregar as configurações: ${settingsError.message}`
    );
  }

  const { data: company, error: companyError } = await supabase
    .from('companies')
    .select('legal_name')
    .eq('id', companyId)
    .maybeSingle();

  if (companyError) {
    throw new Error(
      `Não foi possível carregar os dados da empresa: ${companyError.message}`
    );
  }

  const config = {
    ...CONFIG,
    empresa: company?.legal_name || CONFIG.empresa,
    ...(settings?.data || {}),
  };

  localStorage.setItem(
    obterChaveLocal(companyId),
    JSON.stringify(config)
  );

  return config;
}

export async function saveConfig(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    throw new Error('As configurações informadas são inválidas.');
  }

  const { companyId } = await obterEmpresaAutenticada();

  const atual = getConfig();
  const merged = {
    ...atual,
    ...values,
  };

  // A empresa não pode ser alterada pelo formulário de configurações.
  const { data: company, error: companyError } = await supabase
    .from('companies')
    .select('legal_name')
    .eq('id', companyId)
    .maybeSingle();

  if (companyError) {
    throw new Error(
      `Não foi possível confirmar a empresa: ${companyError.message}`
    );
  }

  if (!company) {
    throw new Error('Empresa não encontrada.');
  }

  merged.empresa = company.legal_name;

  const { error } = await supabase
    .from('company_settings')
    .upsert(
      {
        company_id: companyId,
        data: merged,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: 'company_id',
      }
    );

  if (error) {
    throw new Error(
      `Não foi possível salvar as configurações: ${error.message}`
    );
  }

  localStorage.setItem(
    obterChaveLocal(companyId),
    JSON.stringify(merged)
  );

  return merged;
}

export function resetConfig() {
  try {
    const companyId = localStorage.getItem('ponto.companyId');

    if (companyId) {
      localStorage.removeItem(obterChaveLocal(companyId));
    }

    localStorage.removeItem(LEGACY_CONFIG_KEY);
  } catch (error) {
    console.warn('Não foi possível limpar a configuração local:', error);
  }
}
