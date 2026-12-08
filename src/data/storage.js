import { supabase } from './supabase.js';
import { Capacitor } from '@capacitor/core';

let empregadosCache = [];
let registrosCache = [];
let feriadosCache = [];
let solicitacoesCache = [];
let atividadesCache = [];

const ATTENDANCE_BUCKET = 'attendance-evidence';

// Conversão entre os tipos oficiais do Supabase e os tipos usados pelo React.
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
  ].forEach((key) => localStorage.removeItem(key));
}


export async function getProfileForUser(userId) {
  const client = requireSupabase();

  // O perfil oficial determina a empresa, o papel e o acesso.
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
    throw new Error(`Não foi possível carregar o perfil: ${profileError.message}`);
  }

  if (!profile) return null;

  // Mantém compatibilidade com os componentes React existentes.
  const { data: employee, error: employeeError } = await client
    .from('employees')
    .select('id,data,auth_user_id')
    .eq('auth_user_id', userId)
    .maybeSingle();

  if (employeeError) {
    throw new Error(`Não foi possível carregar os dados do colaborador: ${employeeError.message}`);
  }

  const dados = employee?.data || {};
  const papel = profile.role;

  return {
    ...dados,
    id: employee?.id || profile.id,
    authUserId: profile.id,

    nome: dados.nome || profile.full_name || '',
    cargo: dados.cargo || profile.position || '',
    matricula: dados.matricula || '',
    cpf: dados.cpf || profile.cpf || '',
    email: profile.email || dados.email || '',
    telefone: profile.phone || dados.telefone || '',

    admin: ['owner', 'admin', 'hr'].includes(papel),
    role: papel,

    companyId: profile.company_id,
    company_id: profile.company_id,

    ativo: profile.active,
    active: profile.active,

    requiresPasswordSetup: profile.requires_password_setup,
  };
}


export async function initDB() {
  clearLegacyStorage();
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw new Error(`Não foi possível verificar a sessão: ${sessionError.message}`);
  if (!sessionData.session) {
    clearDB();
    return;
  }

  const [employees, records, holidays, attendanceRecords, requests, activities, settings] = await Promise.all([
    client.from('employees').select('id,data,auth_user_id'),
    client.from('time_records').select('id,employee_id,data'),
    client.from('custom_holidays').select('id,data'),
    client.from('attendance_records')
      .select(`
    id,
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
      .order('marked_at', { ascending: true }),
    client.from('requests').select('id,employee_id,data').order('created_at', { ascending: false }),
    client.from('activities').select('id,employee_id,data').order('created_at', { ascending: false }),
    client.from('app_settings').select('data').eq('id', 'company').maybeSingle(),
  ]);

  for (const result of [employees, records, holidays, attendanceRecords, requests, activities, settings]) {
    if (result.error) throw new Error(`Não foi possível carregar os dados: ${result.error.message}`);
  }

  empregadosCache = (employees.data || []).map((row) => {
    const profile = { ...row.data };
    delete profile.id;
    delete profile.senha;
    return { ...profile, id: row.id };
  });

  const employeeIdByAuth = new Map(
    (employees.data || [])
      .filter((row) => row.auth_user_id)
      .map((row) => [row.auth_user_id, row.id])
  );

  const registrosAntigos = (records.data || []).map((row) => ({
    ...row.data,
    id: row.id,
    idEmpregado: row.employee_id,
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
      console.warn('Não foi possível carregar algumas fotos:', fotoError);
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
    idEmpregado: employeeIdByAuth.get(row.employee_id) || row.employee_id,
    tipo: TIPO_MARCA_BANCO_PARA_APP[row.mark_type] || row.mark_type,
    dataHora: row.marked_at,
    localizacao: {
      lat: Number(row.location_lat),
      lng: Number(row.location_lng),
      acc: Number(row.location_accuracy_m),
    },
    foto: fotosAssinadas.get(row.photo_path) || null,
    fotoPath: row.photo_path,
    justificativa: null,
    nsr: row.nsr,
    recordHash: row.record_hash,
    origem: 'attendance_records',
    dispositivo: row.device_label,
  }));

  registrosCache = [...registrosAntigos, ...registrosOficiais].sort(
    (a, b) => a.dataHora.localeCompare(b.dataHora)
  );
  feriadosCache = (holidays.data || []).map((row) => ({ ...row.data, id: row.id }));
  solicitacoesCache = (requests.data || []).map((row) => ({ ...row.data, id: row.id, employeeId: row.employee_id }));
  atividadesCache = (activities.data || []).map((row) => ({ ...row.data, id: row.id, employeeId: row.employee_id }));
  if (settings.data?.data) {
    localStorage.setItem('ponto.config', JSON.stringify({ ...settings.data.data }));
  }
}

export function getSolicitacoes(employeeId) {
  if (employeeId === undefined) return [...solicitacoesCache];
  return solicitacoesCache.filter((item) => item.employeeId === String(employeeId));
}

export async function carregarSolicitacoes(employeeId) {
  const client = requireSupabase();
  let query = client
    .from('requests')
    .select('id,employee_id,data')
    .order('created_at', { ascending: false });
  if (employeeId !== undefined) query = query.eq('employee_id', String(employeeId));

  const { data, error } = await query;
  if (error) throw new Error(`Não foi possível carregar as solicitações: ${error.message}`);
  const recebidas = (data || []).map((row) => ({
    ...row.data,
    id: row.id,
    employeeId: row.employee_id,
  }));
  if (employeeId === undefined) {
    solicitacoesCache = recebidas;
  } else {
    const outras = solicitacoesCache.filter((item) => item.employeeId !== String(employeeId));
    solicitacoesCache = [...outras, ...recebidas];
  }
  return getSolicitacoes(employeeId);
}

export async function addSolicitacao(employeeId, data) {
  const client = requireSupabase();
  const id = `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const row = {
    id,
    employee_id: String(employeeId),
    data: { ...data, status: 'Pendente' },
  };
  const { error } = await client.from('requests').insert(row);
  if (error) throw new Error(`Não foi possível enviar a solicitação: ${error.message}`);
  const item = { ...row.data, id, employeeId: String(employeeId) };
  solicitacoesCache = [item, ...solicitacoesCache];
  return item;
}

export async function decidirSolicitacao(id, status) {
  if (!['Aprovado', 'Rejeitado'].includes(status)) {
    throw new Error('Status de solicitação inválido.');
  }
  const client = requireSupabase();
  const solicitacao = solicitacoesCache.find((item) => item.id === id);
  if (!solicitacao) throw new Error('Solicitação não encontrada. Atualize a página e tente novamente.');
  if (solicitacao.status !== 'Pendente') throw new Error('Esta solicitação já foi analisada.');

  if (status === 'Aprovado' && ['Ajuste de Ponto', 'Justificativa'].includes(solicitacao.tipo)) {
    const tipo = solicitacao.tipo === 'Justificativa' ? 'justificativa' : solicitacao.tipoRegistro;
    if (!['entrada', 'saida', 'justificativa'].includes(tipo)) {
      throw new Error('A solicitação não contém um tipo de registro válido.');
    }
    const registro = {
      id: `sol-${id}`,
      employee_id: solicitacao.employeeId,
      data: {
        id: `sol-${id}`,
        idEmpregado: solicitacao.employeeId,
        tipo,
        dataHora: `${solicitacao.data}T${solicitacao.horario || '12:00'}:00`,
        localizacao: null,
        foto: solicitacao.foto || null,
        justificativa: solicitacao.motivo,
        origem: 'solicitacao_aprovada',
      },
    };
    const { error: recordError } = await client.from('time_records').upsert(registro, { onConflict: 'id' });
    if (recordError) throw new Error(`Solicitação não aprovada: não foi possível registrar o ponto. ${recordError.message}`);
    registrosCache = [...registrosCache.filter((item) => item.id !== registro.id), registro.data];
  }

  const { data, error } = await client
    .from('requests')
    .update({ data: { ...solicitacao, status } })
    .eq('id', String(id))
    .eq('data->>status', 'Pendente')
    .select('id')
    .maybeSingle();
  if (error) throw new Error(`Não foi possível atualizar a solicitação: ${error.message}`);
  if (!data) throw new Error('A solicitação já foi analisada em outra sessão. Atualize a página.');

  solicitacoesCache = solicitacoesCache.map((item) =>
    item.id === id ? { ...item, status } : item
  );
  return solicitacoesCache.find((item) => item.id === id);
}

export function getAtividades(employeeId) {
  return atividadesCache.filter((item) => item.employeeId === employeeId);
}

export async function addAtividade(employeeId, data) {
  const client = requireSupabase();
  const id = `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const row = { id, employee_id: String(employeeId), data };
  const { error } = await client.from('activities').insert(row);
  if (error) throw new Error(`Não foi possível registrar a atividade: ${error.message}`);
  const item = { ...row.data, id, employeeId: String(employeeId) };
  atividadesCache = [item, ...atividadesCache];
  return item;
}

export function getEmpregados() {
  return empregadosCache;
}

export async function saveEmpregados(lista) {
  const client = requireSupabase();
  const { error } = await client.from('employees').upsert(
    lista.map(({ id, ...data }) => ({ id: String(id), data })),
    { onConflict: 'id' }
  );
  if (error) throw new Error(`Não foi possível salvar o perfil: ${error.message}`);
  empregadosCache = lista;
}

export async function addEmpregado(emp) {
  const client = requireSupabase();
  const novo = {
    ...emp,
    id: Date.now().toString(),
    ativo: true,
    dataAdmissao: new Date().toISOString().slice(0, 10),
  };
  delete novo.senha;
  const { id, ...profileData } = novo;

  const { error } = await client.from('employee_invites').insert({
    id,
    email: novo.email.trim().toLowerCase(),
    data: profileData,
  });
  if (error) throw new Error(`Não foi possível criar o convite: ${error.message}`);
  empregadosCache = [...empregadosCache, novo];
  return novo;
}

export async function updateEmpregado(id, dados) {
  const idx = empregadosCache.findIndex((emp) => emp.id === id);
  if (idx === -1) return null;

  const atualizado = { ...empregadosCache[idx], ...dados };
  delete atualizado.senha;
  const client = requireSupabase();
  const { error } = await client.from('employees')
    .update({ data: Object.fromEntries(Object.entries(atualizado).filter(([key]) => key !== 'id')) })
    .eq('id', String(id));
  if (error) throw new Error(`Não foi possível atualizar o perfil: ${error.message}`);

  empregadosCache[idx] = atualizado;
  return atualizado;
}

export async function deleteEmpregado(id) {
  const client = requireSupabase();
  const { error } = await client.from('employees').delete().eq('id', String(id));
  if (error) throw new Error(`Não foi possível remover o colaborador: ${error.message}`);
  empregadosCache = empregadosCache.filter((emp) => emp.id !== id);
}

export function getRegistros() {
  return registrosCache;
}

export async function addRegistro(reg) {
  const client = requireSupabase();
  const novo = {
    ...reg,
    id: Date.now().toString() + Math.random().toString(36).slice(2, 8),
  };
  const { error } = await client.from('time_records').insert({
    id: novo.id,
    employee_id: String(novo.idEmpregado),
    data: novo,
  });
  if (error) throw new Error(`Não foi possível salvar o ponto: ${error.message}`);

  registrosCache = [...registrosCache, novo];
  return novo;
}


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

  // Confirma a identidade real da sessão Supabase.
  const { data: authData, error: authError } =
    await client.auth.getUser();

  if (authError || !authData.user) {
    throw new Error('Sua sessão expirou. Entre novamente.');
  }

  const user = authData.user;

  // Confirma a empresa e a situação do perfil autenticado.
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, company_id, active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error('Erro ao consultar o perfil: ' + profileError.message);
  }

  if (!profile || !profile.active) {
    throw new Error('Perfil não encontrado ou inativo.');
  }

  // Confirma que o cadastro do funcionário pertence à sessão atual.
  const { data: employee, error: employeeError } = await client
    .from('employees')
    .select('id, auth_user_id')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (employeeError) {
    throw new Error('Erro ao conferir o funcionário: ' + employeeError.message);
  }

  if (!employee || String(employee.id) !== String(employeeId)) {
    throw new Error('O funcionário não corresponde ao usuário autenticado.');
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

  if (fotoBlob.size === 0 || fotoBlob.size > 8 * 1024 * 1024) {
    throw new Error('A fotografia está vazia ou ultrapassa 8 MB.');
  }

  const requestId = crypto.randomUUID();

  const partesData = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const ano = partesData.find((p) => p.type === 'year').value;
  const mes = partesData.find((p) => p.type === 'month').value;

  const photoPath =
    `${profile.company_id}/${user.id}/${ano}/${mes}/${requestId}.jpg`;

  // Primeiro envia a fotografia ao bucket privado.
  const { error: uploadError } = await client.storage
    .from(ATTENDANCE_BUCKET)
    .upload(photoPath, fotoBlob, {
      contentType: fotoBlob.type || 'image/jpeg',
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      'Não foi possível enviar a fotografia: ' + uploadError.message
    );
  }

  // O trigger do banco gera NSR, horário e hash.
  const { data: record, error: recordError } = await client
    .from('attendance_records')
    .insert({
      employee_id: user.id,
      mark_type: markType,
      location_lat: latitude,
      location_lng: longitude,
      location_accuracy_m: accuracy,
      photo_path: photoPath,
      client_request_id: requestId,
      collector_id: Capacitor.isNativePlatform()
        ? 'rfn-android'
        : 'rfn-pwa',
      device_label: dispositivo || navigator.userAgent,
      device_platform: Capacitor.getPlatform(),
      app_version: '1.0.0',
    })
    .select(`
      id,
      nsr,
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

  // Gera URL temporária para exibir a foto no histórico.
  let fotoUrl = null;

  const { data: signedData, error: signedError } = await client.storage
    .from(ATTENDANCE_BUCKET)
    .createSignedUrl(photoPath, 3600);

  if (!signedError) {
    fotoUrl = signedData?.signedUrl || null;
  } else {
    console.warn('Não foi possível gerar URL da foto:', signedError);
  }

  // Adapta o registro oficial ao formato que o painel React já utiliza.
  const item = {
    id: record.id,
    idEmpregado: String(employee.id),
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
    dispositivo: record.device_label,
  };

  registrosCache = [...registrosCache, item].sort(
    (a, b) => a.dataHora.localeCompare(b.dataHora)
  );

  return item;
}

export function getRegistrosPorEmpregado(idEmp, mesAno) {
  return registrosCache.filter((reg) =>
    reg.idEmpregado === idEmp && reg.dataHora.startsWith(mesAno)
  );
}

export function getFeriadosCustom() {
  return feriadosCache;
}

export async function addFeriadoCustom(feriado) {
  const client = requireSupabase();
  const novo = { ...feriado, id: Date.now().toString() };
  const { error } = await client.from('custom_holidays').insert({
    id: novo.id,
    data: novo,
  });
  if (error) throw new Error(`Não foi possível salvar o feriado: ${error.message}`);
  feriadosCache = [...feriadosCache, novo];
  return novo;
}

export async function removeFeriadoCustom(id) {
  const client = requireSupabase();
  const { error } = await client.from('custom_holidays').delete().eq('id', String(id));
  if (error) throw new Error(`Não foi possível remover o feriado: ${error.message}`);
  feriadosCache = feriadosCache.filter((feriado) => feriado.id !== id);
}

export function clearDB() {
  empregadosCache = [];
  registrosCache = [];
  feriadosCache = [];
  solicitacoesCache = [];
  atividadesCache = [];
  clearLegacyStorage();
}

export const resetDB = clearDB;
