
import { supabase } from './supabase.js';
import { Capacitor } from '@capacitor/core';

let empregadosCache = [];
let registrosCache = [];
let feriadosCache = [];
let solicitacoesCache = [];
let atividadesCache = [];

const ATTENDANCE_BUCKET = 'attendance-evidence';
const CONFIG_KEY_PREFIX = 'ponto.config.';

const TIPO_MARCA_BANCO_PARA_APP = {
  entry: 'entrada',
  break_start: 'saida_intervalo',
  break_end: 'volta_intervalo',
  exit: 'saida',
};

const TIPO_MARCA_APP_PARA_BANCO = {
  entrada: 'entry',
  saida_intervalo: 'break_start',
  volta_intervalo: 'break_end',
  saida: 'exit',
};

function requireSupabase() {
  if (!supabase) {
    throw new Error('A conexão com o Supabase não está configurada.');
  }

  return supabase;
}

function clearLegacyStorage() {
  [
    'ponto.empregados',
    'ponto.registros',
    'ponto.feriadosCustom',
    'ponto.initialized',
    'ponto.session',
    'ponto_facil_db',
    'ponto.config',
  ].forEach((key) => localStorage.removeItem(key));
}

function limparDadosSensíveis(dados) {
  const resultado = { ...dados };

  delete resultado.id;
  delete resultado.senha;
  delete resultado.auth_user_id;
  delete resultado.authUserId;
  delete resultado.company_id;
  delete resultado.companyId;
  delete resultado.role;

  return resultado;
}

function gerarId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
}

async function obterContextoEmpresa() {
  const client = requireSupabase();

  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();

  if (authError || !user) {
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, company_id, role, active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Não foi possível identificar sua empresa: ${profileError.message}`
    );
  }

  if (!profile || !profile.active || !profile.company_id) {
    throw new Error('Usuário sem empresa ativa vinculada.');
  }

  localStorage.setItem('ponto.companyId', profile.company_id);

  return {
    user,
    userId: user.id,
    companyId: profile.company_id,
    role: profile.role,
  };
}

async function obterMensagemErroFuncao(error) {
  if (error?.context?.json) {
    try {
      const resposta = await error.context.json();

      if (resposta?.error) {
        return resposta.error;
      }
    } catch {
      // Mantém a mensagem original.
    }
  }

  return error?.message || 'Não foi possível concluir a operação.';
}

/* =========================================================
   PERFIL E AUTENTICAÇÃO
========================================================= */

export async function getProfileForUser(userId) {
  const client = requireSupabase();

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select(`
      id,
      company_id,
      role,
      full_name,
      cpf,
      phone,
      email,
      position,
      active,
      requires_password_setup
    `)
    .eq('id', userId)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Não foi possível carregar o perfil: ${profileError.message}`
    );
  }

  if (!profile) return null;

  const { data: employee, error: employeeError } = await client
    .from('employees')
    .select('id,data,auth_user_id,company_id')
    .eq('auth_user_id', userId)
    .eq('company_id', profile.company_id)
    .maybeSingle();

  if (employeeError) {
    throw new Error(
      `Não foi possível carregar os dados do colaborador: ${employeeError.message}`
    );
  }

  const dados = employee?.data || {};
  const papel = profile.role;

  return {
    ...dados,

    id: employee?.id || profile.id,
    authUserId: profile.id,

    nome: profile.full_name || dados.nome || '',
    cargo: profile.position || dados.cargo || '',
    matricula: dados.matricula || '',
    cpf: profile.cpf || dados.cpf || '',
    email: profile.email || dados.email || '',
    telefone: profile.phone || dados.telefone || '',

    role: papel,
    admin: ['owner', 'admin', 'hr'].includes(papel),

    companyId: profile.company_id,
    company_id: profile.company_id,

    ativo: profile.active,
    active: profile.active,

    requiresPasswordSetup: profile.requires_password_setup,
  };
}

/* =========================================================
   INICIALIZAÇÃO E CARREGAMENTO DOS DADOS DA EMPRESA
========================================================= */

export async function initDB() {
  clearLegacyStorage();

  const client = requireSupabase();

  const {
    data: sessionData,
    error: sessionError,
  } = await client.auth.getSession();

  if (sessionError) {
    throw new Error(
      `Não foi possível verificar a sessão: ${sessionError.message}`
    );
  }

  if (!sessionData.session) {
    clearDB();
    return;
  }

  const userId = sessionData.session.user.id;

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id,company_id,active')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Não foi possível identificar a empresa: ${profileError.message}`
    );
  }

  if (!profile || !profile.active || !profile.company_id) {
    clearDB();
    throw new Error('Perfil inativo ou sem empresa vinculada.');
  }

  const companyId = profile.company_id;

  localStorage.setItem('ponto.companyId', companyId);

  const [
    employees,
    profiles,
    records,
    holidays,
    attendanceRecords,
    requests,
    activities,
    settings,
    company,
  ] = await Promise.all([
    client
      .from('employees')
      .select('id,data,auth_user_id,company_id')
      .eq('company_id', companyId),

    client
      .from('profiles')
      .select('id,role,active,requires_password_setup')
      .eq('company_id', companyId),

    client
      .from('time_records')
      .select('id,employee_id,company_id,data')
      .eq('company_id', companyId),

    client
      .from('custom_holidays')
      .select('id,data,company_id')
      .eq('company_id', companyId),

    client
      .from('attendance_records')
      .select(`
        id,
        company_id,
        employee_id,
        mark_type,
        marked_at,
        location_lat,
        location_lng,
        location_accuracy_m,
        photo_path,
        nsr,
        record_hash,
        device_label,
        device_platform
      `)
      .eq('company_id', companyId)
      .order('marked_at', { ascending: true }),

    client
      .from('requests')
      .select('id,employee_id,company_id,data')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false }),

    client
      .from('activities')
      .select('id,employee_id,company_id,data')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false }),

    client
      .from('company_settings')
      .select('data')
      .eq('company_id', companyId)
      .maybeSingle(),

    client
      .from('companies')
      .select('id,legal_name,city,state,time_zone')
      .eq('id', companyId)
      .maybeSingle(),
  ]);

  for (const result of [
    employees,
    profiles,
    records,
    holidays,
    attendanceRecords,
    requests,
    activities,
    settings,
    company,
  ]) {
    if (result.error) {
      throw new Error(
        `Não foi possível carregar os dados da empresa: ${result.error.message}`
      );
    }
  }

  const perfisPorUsuario = new Map(
    (profiles.data || []).map((profile) => [profile.id, profile])
  );

  empregadosCache = (employees.data || []).map((row) => {
    const dados = { ...(row.data || {}) };
    const perfil = row.auth_user_id
      ? perfisPorUsuario.get(row.auth_user_id)
      : null;

    delete dados.id;
    delete dados.senha;
    delete dados.auth_user_id;
    delete dados.company_id;
    delete dados.companyId;
    delete dados.role;

    // O papel oficial vem de profiles; o JSON legado não define privilégios.
    const role = perfil?.role || 'employee';
    const ativo = perfil ? perfil.active === true : dados.ativo !== false;

    return {
      ...dados,
      id: row.id,
      authUserId: row.auth_user_id,
      companyId: row.company_id,
      role,
      admin: ['owner', 'admin', 'hr'].includes(role),
      isOwner: role === 'owner',
      ativo,
      active: ativo,
    };
  });

  const employeeIdByAuth = new Map(
    (employees.data || [])
      .filter((row) => row.auth_user_id)
      .map((row) => [row.auth_user_id, row.id])
  );

  const registrosAntigos = (records.data || []).map((row) => ({
    ...(row.data || {}),
    id: row.id,
    idEmpregado: row.employee_id,
    companyId: row.company_id,
  }));

  const caminhosFotos = [
    ...new Set(
      (attendanceRecords.data || [])
        .map((row) => row.photo_path)
        .filter(Boolean)
    ),
  ];

  const fotosAssinadas = new Map();

  if (caminhosFotos.length > 0) {
    const { data: arquivos, error: fotoError } = await client.storage
      .from(ATTENDANCE_BUCKET)
      .createSignedUrls(caminhosFotos, 3600);

    if (fotoError) {
      console.warn(
        'Não foi possível carregar algumas fotografias:',
        fotoError
      );
    } else {
      (arquivos || []).forEach((arquivo) => {
        if (arquivo.path && arquivo.signedUrl) {
          fotosAssinadas.set(arquivo.path, arquivo.signedUrl);
        }
      });
    }
  }

  const registrosOficiais = (attendanceRecords.data || []).map((row) => ({
    id: row.id,
    idEmpregado:
      employeeIdByAuth.get(row.employee_id) || row.employee_id,

    companyId: row.company_id,

    tipo:
      TIPO_MARCA_BANCO_PARA_APP[row.mark_type] || row.mark_type,

    dataHora: row.marked_at,

    localizacao: {
      lat: row.location_lat == null ? null : Number(row.location_lat),
      lng: row.location_lng == null ? null : Number(row.location_lng),
      acc:
        row.location_accuracy_m == null
          ? null
          : Number(row.location_accuracy_m),
    },

    foto: fotosAssinadas.get(row.photo_path) || null,
    fotoPath: row.photo_path,

    justificativa: null,
    nsr: row.nsr,
    recordHash: row.record_hash,
    origem: 'attendance_records',
    dispositivo: row.device_label,
  }));

  registrosCache = [
    ...registrosAntigos,
    ...registrosOficiais,
  ].sort((a, b) =>
    String(a.dataHora || '').localeCompare(String(b.dataHora || ''))
  );

  feriadosCache = (holidays.data || []).map((row) => ({
    ...(row.data || {}),
    id: row.id,
    companyId: row.company_id,
  }));

  solicitacoesCache = (requests.data || []).map((row) => ({
    ...(row.data || {}),
    id: row.id,
    employeeId: row.employee_id,
    companyId: row.company_id,
  }));

  atividadesCache = (activities.data || []).map((row) => ({
    ...(row.data || {}),
    id: row.id,
    employeeId: row.employee_id,
    companyId: row.company_id,
  }));

  const configData = {
    ...(settings.data?.data || {}),
    empresa: company.data?.legal_name || 'PontoFácil',
  };

  localStorage.setItem(
    `${CONFIG_KEY_PREFIX}${companyId}`,
    JSON.stringify(configData)
  );
}

/* =========================================================
   SOLICITAÇÕES
========================================================= */

export function getSolicitacoes(employeeId) {
  if (employeeId === undefined) {
    return [...solicitacoesCache];
  }

  return solicitacoesCache.filter(
    (item) => String(item.employeeId) === String(employeeId)
  );
}

export async function carregarSolicitacoes(employeeId) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  let query = client
    .from('requests')
    .select('id,employee_id,company_id,data')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (employeeId !== undefined) {
    query = query.eq('employee_id', String(employeeId));
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(
      `Não foi possível carregar as solicitações: ${error.message}`
    );
  }

  const recebidas = (data || []).map((row) => ({
    ...(row.data || {}),
    id: row.id,
    employeeId: row.employee_id,
    companyId: row.company_id,
  }));

  if (employeeId === undefined) {
    solicitacoesCache = recebidas;
  } else {
    const outras = solicitacoesCache.filter(
      (item) => String(item.employeeId) !== String(employeeId)
    );

    solicitacoesCache = [...outras, ...recebidas];
  }

  return getSolicitacoes(employeeId);
}

export async function addSolicitacao(employeeId, data) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const id = gerarId();

  const row = {
    id,
    employee_id: String(employeeId),
    company_id: companyId,
    data: {
      ...data,
      status: 'Pendente',
    },
  };

  const { error } = await client
    .from('requests')
    .insert(row);

  if (error) {
    throw new Error(
      `Não foi possível enviar a solicitação: ${error.message}`
    );
  }

  const item = {
    ...row.data,
    id,
    employeeId: String(employeeId),
    companyId,
  };

  solicitacoesCache = [item, ...solicitacoesCache];

  return item;
}

export async function decidirSolicitacao(id, status) {
  if (!['Aprovado', 'Rejeitado'].includes(status)) {
    throw new Error('Status de solicitação inválido.');
  }

  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const solicitacao = solicitacoesCache.find(
    (item) => String(item.id) === String(id)
  );

  if (!solicitacao) {
    throw new Error(
      'Solicitação não encontrada. Atualize a página e tente novamente.'
    );
  }

  if (String(solicitacao.companyId) !== String(companyId)) {
    throw new Error('Solicitação não pertence à empresa atual.');
  }

  if (solicitacao.status !== 'Pendente') {
    throw new Error('Esta solicitação já foi analisada.');
  }

  if (
    status === 'Aprovado' &&
    ['Ajuste de Ponto', 'Justificativa'].includes(solicitacao.tipo)
  ) {
    const tipo =
      solicitacao.tipo === 'Justificativa'
        ? 'justificativa'
        : solicitacao.tipoRegistro;

    if (!['entrada', 'saida', 'justificativa'].includes(tipo)) {
      throw new Error(
        'A solicitação não contém um tipo de registro válido.'
      );
    }

    const registroId = `sol-${id}`;

    const registro = {
      id: registroId,
      employee_id: String(solicitacao.employeeId),
      company_id: companyId,

      data: {
        id: registroId,
        idEmpregado: String(solicitacao.employeeId),
        tipo,
        dataHora: `${solicitacao.data}T${solicitacao.horario || '12:00'}:00`,
        localizacao: null,
        foto: solicitacao.foto || null,
        justificativa: solicitacao.motivo,
        origem: 'solicitacao_aprovada',
      },
    };

    const { error: recordError } = await client
      .from('time_records')
      .upsert(registro, { onConflict: 'id' });

    if (recordError) {
      throw new Error(
        `Solicitação não aprovada: não foi possível registrar o ponto. ${recordError.message}`
      );
    }

    registrosCache = [
      ...registrosCache.filter(
        (item) => String(item.id) !== String(registroId)
      ),
      {
        ...registro.data,
        companyId,
      },
    ];
  }

  const { data, error } = await client
    .from('requests')
    .update({
      data: {
        ...solicitacao,
        status,
      },
    })
    .eq('id', String(id))
    .eq('company_id', companyId)
    .eq('data->>status', 'Pendente')
    .select('id')
    .maybeSingle();

  if (error) {
    throw new Error(
      `Não foi possível atualizar a solicitação: ${error.message}`
    );
  }

  if (!data) {
    throw new Error(
      'A solicitação já foi analisada em outra sessão. Atualize a página.'
    );
  }

  solicitacoesCache = solicitacoesCache.map((item) =>
    String(item.id) === String(id)
      ? { ...item, status }
      : item
  );

  return solicitacoesCache.find(
    (item) => String(item.id) === String(id)
  );
}

/* =========================================================
   ATIVIDADES
========================================================= */

export function getAtividades(employeeId) {
  if (employeeId === undefined) {
    return [...atividadesCache];
  }

  return atividadesCache.filter(
    (item) => String(item.employeeId) === String(employeeId)
  );
}

export async function addAtividade(employeeId, data) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const id = gerarId();

  const row = {
    id,
    employee_id: String(employeeId),
    company_id: companyId,
    data,
  };

  const { error } = await client
    .from('activities')
    .insert(row);

  if (error) {
    throw new Error(
      `Não foi possível registrar a atividade: ${error.message}`
    );
  }

  const item = {
    ...data,
    id,
    employeeId: String(employeeId),
    companyId,
  };

  atividadesCache = [item, ...atividadesCache];

  return item;
}

/* =========================================================
   EMPREGADOS
========================================================= */

export function getEmpregados() {
  return [...empregadosCache];
}

export async function saveEmpregados(lista) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  if (!Array.isArray(lista)) {
    throw new Error('A lista de colaboradores é inválida.');
  }

  const linhas = lista.map((emp) => {
    const authUserId = emp.authUserId || emp.auth_user_id || null;

    return {
      id: String(emp.id),
      company_id: companyId,
      auth_user_id: authUserId,
      data: limparDadosSensíveis(emp),
    };
  });

  const { error } = await client
    .from('employees')
    .upsert(linhas, { onConflict: 'id' });

  if (error) {
    throw new Error(
      `Não foi possível salvar os colaboradores: ${error.message}`
    );
  }

  empregadosCache = lista.map((emp) => ({
    ...emp,
    companyId,
  }));
}

export async function addEmpregado(emp) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  if (!emp?.nome || !emp?.email) {
    throw new Error('Informe o nome e o e-mail do colaborador.');
  }

  const role = emp.admin ? 'admin' : 'employee';

  const body = {
    full_name: String(emp.nome).trim(),
    email: String(emp.email).trim().toLowerCase(),
    cpf: String(emp.cpf || '').replace(/\D/g, ''),
    phone: String(emp.telefone || '').trim(),
    position: String(emp.cargo || '').trim(),
    matricula: String(emp.matricula || '').trim(),
    role,
    work_location_mode: emp.work_location_mode || 'mixed',
    jornada: emp.jornada,
  };

  const { data, error } = await client.functions.invoke(
    'invite-employee',
    { body }
  );

  if (error) {
    throw new Error(await obterMensagemErroFuncao(error));
  }

  if (!data?.success || !data.employee) {
    throw new Error(
      data?.error || 'Não foi possível criar o convite do colaborador.'
    );
  }

  const novo = {
    ...data.employee,
    id: data.employee.id,
    authUserId: data.employee.auth_user_id || data.employee.id,
    companyId,
    company_id: companyId,
    nome: data.employee.nome || body.full_name,
    cargo: data.employee.cargo || body.position,
    matricula: data.employee.matricula || body.matricula,
    cpf: data.employee.cpf || body.cpf,
    email: data.employee.email || body.email,
    telefone: data.employee.telefone || body.phone,
    role: data.employee.role || role,
    isOwner: data.employee.role === 'owner',
    admin: data.employee.admin ?? (role === 'admin'),
    ativo: true,
    jornada: data.employee.jornada || emp.jornada,
  };

  empregadosCache = [
    ...empregadosCache.filter(
      (item) => String(item.id) !== String(novo.id)
    ),
    novo,
  ];

  return novo;
}

export async function updateEmpregado(id, dados) {
  const client = requireSupabase();
  const contexto = await obterContextoEmpresa();

  const idx = empregadosCache.findIndex(
    (emp) => String(emp.id) === String(id)
  );

  if (idx === -1) {
    throw new Error('Colaborador não encontrado na empresa atual.');
  }

  const original = empregadosCache[idx];

  if (String(original.companyId || original.company_id) !== String(contexto.companyId)) {
    throw new Error('Este colaborador não pertence à empresa atual.');
  }

  if (
    original.role === 'owner' &&
    (dados.ativo === false || dados.admin === false)
  ) {
    throw new Error('O proprietário principal não pode ser desativado ou rebaixado.');
  }

  const atualizado = {
    ...original,
    ...dados,
  };
  const legado = limparDadosSensíveis(atualizado);
  legado.ativo = atualizado.ativo !== false;

  const { error: employeeError } = await client
    .from('employees')
    .update({ data: legado })
    .eq('id', String(id))
    .eq('company_id', contexto.companyId);

  if (employeeError) {
    throw new Error(
      `Não foi possível atualizar os dados do colaborador: ${employeeError.message}`
    );
  }

  const authUserId = original.authUserId || original.auth_user_id;

  if (
    authUserId &&
    ['owner', 'admin'].includes(contexto.role)
  ) {
    const papelAtual = original.role || 'employee';

    // O proprietário principal nunca é rebaixado pelo formulário comum.
    const novoPapel =
      papelAtual === 'owner'
        ? 'owner'
        : papelAtual === 'hr'
          ? 'hr'
          : atualizado.admin
            ? 'admin'
            : 'employee';

    const profileUpdate = {
      full_name: String(atualizado.nome || '').trim(),
      position: String(atualizado.cargo || '').trim(),
      cpf: String(atualizado.cpf || '').replace(/\D/g, '') || null,
      phone: String(atualizado.telefone || '').trim() || null,
      role: novoPapel,
    };

    const { error: profileError } = await client
      .from('profiles')
      .update(profileUpdate)
      .eq('id', authUserId)
      .eq('company_id', contexto.companyId);

    if (profileError) {
      throw new Error(
        `Os dados básicos foram salvos, mas não foi possível atualizar o perfil oficial: ${profileError.message}`
      );
    }

    atualizado.role = novoPapel;
    atualizado.authUserId = authUserId;
    atualizado.companyId = contexto.companyId;
  }

  empregadosCache[idx] = atualizado;

  return atualizado;
}

export async function deleteEmpregado(id) {
  const client = requireSupabase();
  const contexto = await obterContextoEmpresa();

  const idx = empregadosCache.findIndex(
    (emp) => String(emp.id) === String(id)
  );

  if (idx === -1) {
    throw new Error('Colaborador não encontrado.');
  }

  const original = empregadosCache[idx];

  if (String(original.companyId || original.company_id) !== String(contexto.companyId)) {
    throw new Error('Este colaborador não pertence à empresa atual.');
  }

  const authUserId = original.authUserId || original.auth_user_id;

  if (original.role === 'owner') {
    throw new Error('O proprietário principal não pode ser removido por esta tela.');
  }

  const dados = limparDadosSensíveis(original);
  dados.ativo = false;

  // Preserva o histórico e desativa o acesso, em vez de apagar registros.
  const { error: employeeError } = await client
    .from('employees')
    .update({ data: dados })
    .eq('id', String(id))
    .eq('company_id', contexto.companyId);

  if (employeeError) {
    throw new Error(
      `Não foi possível desativar o colaborador: ${employeeError.message}`
    );
  }

  if (authUserId) {
    const { error: profileError } = await client
      .from('profiles')
      .update({ active: false })
      .eq('id', authUserId)
      .eq('company_id', contexto.companyId);

    if (profileError) {
      throw new Error(
        `O cadastro foi desativado, mas não foi possível bloquear o perfil de acesso: ${profileError.message}`
      );
    }
  }

  empregadosCache[idx] = {
    ...original,
    ativo: false,
    active: false,
  };

  return empregadosCache[idx];
}

/* =========================================================
   REGISTROS ANTIGOS DE PONTO
========================================================= */

export function getRegistros() {
  return [...registrosCache];
}

export async function addRegistro(reg) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const novo = {
    ...reg,
    id: gerarId(),
  };

  const { error } = await client
    .from('time_records')
    .insert({
      id: novo.id,
      employee_id: String(novo.idEmpregado),
      company_id: companyId,
      data: novo,
    });

  if (error) {
    throw new Error(
      `Não foi possível salvar o ponto: ${error.message}`
    );
  }

  registrosCache = [
    ...registrosCache,
    {
      ...novo,
      companyId,
    },
  ];

  return novo;
}

/* =========================================================
   MARCAÇÕES OFICIAIS COM FOTO E GPS
========================================================= */

function dataUrlParaBlob(dataUrl) {
  const partes = String(dataUrl).match(
    /^data:([^;,]+);base64,(.+)$/
  );

  if (!partes) {
    throw new Error('A fotografia possui um formato inválido.');
  }

  const mime = partes[1];
  const base64 = partes[2];
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);

  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }

  return new Blob([bytes], { type: mime });
}

export async function addAttendanceRecord({
  employeeId,
  tipo,
  localizacao,
  fotoDataUrl,
  dispositivo,
}) {
  const client = requireSupabase();

  const {
    data: authData,
    error: authError,
  } = await client.auth.getUser();

  if (authError || !authData.user) {
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const user = authData.user;

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id,company_id,active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Erro ao consultar o perfil: ${profileError.message}`
    );
  }

  if (!profile || !profile.active || !profile.company_id) {
    throw new Error('Perfil não encontrado, inativo ou sem empresa vinculada.');
  }

  const { data: employee, error: employeeError } = await client
    .from('employees')
    .select('id,auth_user_id,company_id')
    .eq('auth_user_id', user.id)
    .eq('company_id', profile.company_id)
    .maybeSingle();

  if (employeeError) {
    throw new Error(
      `Erro ao conferir o funcionário: ${employeeError.message}`
    );
  }

  if (
    !employee ||
    String(employee.id) !== String(employeeId) ||
    String(employee.auth_user_id) !== String(user.id)
  ) {
    throw new Error(
      'O funcionário não corresponde ao usuário autenticado.'
    );
  }

  const markType = TIPO_MARCA_APP_PARA_BANCO[tipo];

  if (!markType) {
    throw new Error('Tipo de marcação inválido.');
  }

  const latitude = Number(localizacao?.lat);
  const longitude = Number(localizacao?.lng);
  const accuracy = Number(localizacao?.acc);

  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(accuracy) ||
    accuracy <= 0
  ) {
    throw new Error('Localização GPS inválida.');
  }

  if (!fotoDataUrl) {
    throw new Error('A fotografia é obrigatória.');
  }

  const fotoBlob = dataUrlParaBlob(fotoDataUrl);

  if (
    fotoBlob.size === 0 ||
    fotoBlob.size > 8 * 1024 * 1024
  ) {
    throw new Error('A fotografia está vazia ou ultrapassa 8 MB.');
  }

  const tiposPermitidos = [
    'image/jpeg',
    'image/png',
    'image/webp',
  ];

  if (!tiposPermitidos.includes(fotoBlob.type)) {
    throw new Error('Formato de fotografia não permitido.');
  }

  const requestId = gerarId();

  const partesData = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const ano = partesData.find((p) => p.type === 'year').value;
  const mes = partesData.find((p) => p.type === 'month').value;

  const extensao = fotoBlob.type === 'image/png'
    ? 'png'
    : fotoBlob.type === 'image/webp'
      ? 'webp'
      : 'jpg';

  const photoPath =
    `${profile.company_id}/${user.id}/${ano}/${mes}/${requestId}.${extensao}`;

  const { error: uploadError } = await client.storage
    .from(ATTENDANCE_BUCKET)
    .upload(photoPath, fotoBlob, {
      contentType: fotoBlob.type,
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      `Não foi possível enviar a fotografia: ${uploadError.message}`
    );
  }

  const { data: record, error: recordError } = await client
    .from('attendance_records')
    .insert({
      company_id: profile.company_id,
      employee_id: user.id,
      mark_type: markType,
      location_lat: latitude,
      location_lng: longitude,
      location_accuracy_m: accuracy,
      photo_path: photoPath,
      client_request_id: requestId,
      collector_id: Capacitor.isNativePlatform()
        ? 'rfn-android'
        : 'rfn-desktop',
      device_label: dispositivo || navigator.userAgent,
      device_platform: Capacitor.getPlatform(),
      app_version: '1.0.0',
    })
    .select(`
      id,
      nsr,
      company_id,
      mark_type,
      marked_at,
      received_at,
      location_lat,
      location_lng,
      location_accuracy_m,
      photo_path,
      record_hash
    `)
    .single();

  if (recordError) {
    throw new Error(
      'A fotografia foi enviada, mas o registro do ponto falhou. ' +
      'O arquivo ficou armazenado em ' + photoPath +
      '. Detalhe: ' + recordError.message
    );
  }

  let fotoUrl = null;

  const {
    data: signedData,
    error: signedError,
  } = await client.storage
    .from(ATTENDANCE_BUCKET)
    .createSignedUrl(photoPath, 3600);

  if (!signedError) {
    fotoUrl = signedData?.signedUrl || null;
  } else {
    console.warn(
      'Não foi possível gerar URL da fotografia:',
      signedError
    );
  }

  const item = {
    id: record.id,
    idEmpregado: String(employee.id),
    companyId: record.company_id,

    tipo,
    dataHora: record.marked_at,

    localizacao: {
      lat: Number(record.location_lat),
      lng: Number(record.location_lng),
      acc: Number(record.location_accuracy_m),
    },

    foto: fotoUrl,
    fotoPath: record.photo_path,

    justificativa: null,
    nsr: record.nsr,
    recordHash: record.record_hash,
    origem: 'attendance_records',
    dispositivo: dispositivo || navigator.userAgent,
  };

  registrosCache = [
    ...registrosCache,
    item,
  ].sort((a, b) =>
    String(a.dataHora).localeCompare(String(b.dataHora))
  );

  return item;
}

export function getRegistrosPorEmpregado(idEmp, mesAno) {
  return registrosCache.filter((reg) =>
    String(reg.idEmpregado) === String(idEmp) &&
    String(reg.dataHora || '').startsWith(mesAno)
  );
}

/* =========================================================
   FERIADOS PERSONALIZADOS
========================================================= */

export function getFeriadosCustom() {
  return [...feriadosCache];
}

export async function addFeriadoCustom(feriado) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const novo = {
    ...feriado,
    id: gerarId(),
    companyId,
  };

  const { error } = await client
    .from('custom_holidays')
    .insert({
      id: novo.id,
      company_id: companyId,
      data: {
        nome: novo.nome,
        data: novo.data,
      },
    });

  if (error) {
    throw new Error(
      `Não foi possível salvar o feriado: ${error.message}`
    );
  }

  feriadosCache = [
    ...feriadosCache,
    novo,
  ];

  return novo;
}

export async function removeFeriadoCustom(id) {
  const client = requireSupabase();
  const { companyId } = await obterContextoEmpresa();

  const { error } = await client
    .from('custom_holidays')
    .delete()
    .eq('id', String(id))
    .eq('company_id', companyId);

  if (error) {
    throw new Error(
      `Não foi possível remover o feriado: ${error.message}`
    );
  }

  feriadosCache = feriadosCache.filter(
    (feriado) => String(feriado.id) !== String(id)
  );
}

/* =========================================================
   LIMPEZA DE SESSÃO E CACHE
========================================================= */

export function clearDB() {
  empregadosCache = [];
  registrosCache = [];
  feriadosCache = [];
  solicitacoesCache = [];
  atividadesCache = [];

  localStorage.removeItem('ponto.companyId');

  clearLegacyStorage();
}

export const resetDB = clearDB;
