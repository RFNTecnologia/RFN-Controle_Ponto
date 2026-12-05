import { ehFeriado, ehDomingo, ehSabado, diaUtil, todosFeriados } from '../data/feriados.js';
import { getEmpregados, getRegistros } from '../data/storage.js';
import { getConfig } from '../data/config.js';
import { obterJornada, ehDiaPrevisto } from './jornada.js';

// Re-export para compatibilidade com componentes existentes.
export { ehDomingo, ehFeriado, ehSabado, diaUtil, todosFeriados };

const TIPOS_MARCACAO_PONTO = [
  'entrada',
  'saida_intervalo',
  'volta_intervalo',
  'saida',
];

// Converte HH:MM para minutos desde 00:00.
export function hmParaMinutos(hhmm) {
  if (typeof hhmm !== 'string' || !/^\d{1,2}:\d{2}$/.test(hhmm)) {
    throw new Error(`Horário inválido: ${hhmm}`);
  }

  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Horário inválido: ${hhmm}`);
  }

  return h * 60 + m;
}

export function minutosParaHM(min) {
  const valor = Number(min) || 0;
  const sinal = valor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(valor));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function minutosParaHoras(min) {
  const valor = Number(min) || 0;
  const sinal = valor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(valor));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${h}h${String(m).padStart(2, '0')}min`;
}

/**
 * Calcula os períodos efetivamente trabalhados com base nas marcações.
 * Para registros antigos que só possuem entrada/saída, desconta o intervalo
 * da jornada informada. O segundo parâmetro é opcional para manter compatibilidade.
 */
export function minutosTrabalhadosDia(registrosDia, jornada = null) {
  const config = getConfig();
  const horario = jornada || {
    inicioAlmoco: config.inicioAlmoco,
    fimAlmoco: config.fimAlmoco,
  };

  const ordenados = [...(registrosDia || [])].sort((a, b) =>
    String(a.dataHora || '').localeCompare(String(b.dataHora || ''))
  );

  const temMarcacaoIntervalo = ordenados.some((registro) =>
    registro.tipo === 'saida_intervalo' || registro.tipo === 'volta_intervalo'
  );

  let totalMs = 0;
  let inicioPeriodo = null;

  for (const registro of ordenados) {
    const instante = new Date(registro.dataHora).getTime();
    if (!Number.isFinite(instante)) continue;

    if (registro.tipo === 'entrada' || registro.tipo === 'volta_intervalo') {
      if (inicioPeriodo === null) inicioPeriodo = instante;
      continue;
    }

    if (registro.tipo === 'saida_intervalo' || registro.tipo === 'saida') {
      if (inicioPeriodo !== null && instante > inicioPeriodo) {
        totalMs += instante - inicioPeriodo;
      }
      inicioPeriodo = null;
    }
  }

  let totalMinutos = Math.round(totalMs / 60000);

  // Compatibilidade com registros antigos sem marcações reais de intervalo.
  if (!temMarcacaoIntervalo && totalMinutos >= 6 * 60) {
    const iniAlmoco = hmParaMinutos(horario.inicioAlmoco);
    const fimAlmoco = hmParaMinutos(horario.fimAlmoco);
    const almocoMinutos = Math.max(0, fimAlmoco - iniAlmoco);
    totalMinutos -= almocoMinutos;
  }

  return Math.max(0, totalMinutos);
}

/**
 * Analisa o dia considerando a escala individual do colaborador.
 * O terceiro parâmetro é opcional para manter compatibilidade com chamadas antigas.
 */
export function analisarDia(dataISO, registrosDia, emp = null) {
  const feriado = ehFeriado(dataISO);
  if (feriado) {
    return {
      tipo: 'feriado',
      label: `Feriado: ${feriado.nome || ''}`,
      falta: false,
    };
  }

  const diaPrevisto = emp
    ? ehDiaPrevisto(emp, dataISO)
    : diaUtil(dataISO);

  if (!diaPrevisto && (!registrosDia || registrosDia.length === 0)) {
    return { tipo: 'descanso', label: 'Descanso', falta: false };
  }

  if (!registrosDia || registrosDia.length === 0) {
    return { tipo: 'falta', label: 'Falta não justificada', falta: true };
  }

  const ordenados = [...registrosDia].sort((a, b) =>
    String(a.dataHora || '').localeCompare(String(b.dataHora || ''))
  );
  const justificativa = ordenados.find((registro) => registro.tipo === 'justificativa');

  if (justificativa) {
    return {
      tipo: 'justificado',
      label: justificativa.justificativa || 'Justificado',
      falta: false,
    };
  }

  const temEntrada = ordenados.some((registro) => registro.tipo === 'entrada');
  const temSaidaFinal = ordenados.some((registro) => registro.tipo === 'saida');
  const ultimoRegistro = ordenados[ordenados.length - 1];

  if (!temEntrada) {
    return {
      tipo: diaPrevisto ? 'falta' : 'registro_folga',
      label: diaPrevisto ? 'Falta' : 'Registro em dia de descanso',
      falta: diaPrevisto,
    };
  }

  if (ultimoRegistro?.tipo === 'saida_intervalo') {
    return { tipo: 'em_intervalo', label: 'Em intervalo', falta: false };
  }

  if (!temSaidaFinal) {
    return { tipo: 'sem_saida', label: 'Saída não registrada', falta: false };
  }

  if (!diaPrevisto) {
    return { tipo: 'trabalhado_folga', label: 'Trabalho em dia de descanso', falta: false };
  }

  return { tipo: 'ok', label: 'OK', falta: false };
}

// Retorna todos os dias do mês.
export function diasDoMes(ano, mes) {
  const dias = [];
  const ultimo = new Date(ano, mes + 1, 0).getDate();

  for (let d = 1; d <= ultimo; d++) {
    const iso = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const wd = new Date(`${iso}T12:00:00`).getDay();
    dias.push({ data: iso, diaSemana: wd });
  }

  return dias;
}

function buscarEmpregado(idEmp) {
  return getEmpregados().find((emp) => String(emp.id) === String(idEmp)) || null;
}

// Estatísticas mensais usando a jornada individual de cada funcionário.
export function calcularMes(idEmp, mesAno) {
  const [ano, mes] = mesAno.split('-').map(Number);
  const emp = buscarEmpregado(idEmp);
  const jornada = obterJornada(emp);
  const registros = getRegistrosMes(idEmp, mesAno);
  const todasDias = diasDoMes(ano, mes - 1);
  const dados = {};

  todasDias.forEach(({ data }) => {
    const regDia = registros.filter((r) => String(r.dataHora || '').startsWith(data));
    const minTrab = minutosTrabalhadosDia(regDia, jornada);
    const status = analisarDia(data, regDia, emp);
    const previsto = emp ? ehDiaPrevisto(emp, data) : diaUtil(data);
    const minutosNormais = previsto
      ? Math.min(minTrab, jornada.jornadaDiariaMinutos)
      : 0;
    const minutosExtras = previsto
      ? Math.max(0, minTrab - jornada.jornadaDiariaMinutos)
      : minTrab;

    dados[data] = {
      ...status,
      minutos: minTrab,
      minutosNormais,
      minutosExtras,
      diaPrevisto: previsto,
      registros: regDia,
    };
  });

  let diasUteis = 0;
  let diasTrab = 0;
  let diasFalta = 0;
  let diasJust = 0;
  let totalMinTrab = 0;
  let totalMinEsperado = 0;
  let totalMinNormais = 0;
  let totalMinExtras = 0;

  const hoje = new Date();
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;

  todasDias.forEach(({ data }) => {
    if (data > hojeISO) return;

    const dia = dados[data];
    const previsto = dia.diaPrevisto && !ehFeriado(data);

    if (previsto) {
      diasUteis++;
      totalMinEsperado += jornada.jornadaDiariaMinutos;

      if (dia.tipo === 'falta') {
        diasFalta++;
      } else if (dia.tipo === 'justificado') {
        diasJust++;
      }
    }

    // Marcações realizadas em dias de descanso também são contabilizadas,
    // mas ficam identificadas separadamente no cartão de ponto.
    if (dia.minutos > 0) {
      diasTrab++;
      totalMinTrab += dia.minutos;
      totalMinNormais += dia.minutosNormais;
      totalMinExtras += dia.minutosExtras;
    }
  });

  // Mantém a regra histórica do saldo (total trabalhado menos jornada normal prevista).
  // O total de horas extras também fica disponível separadamente em totalMinExtras.
  const saldoMin = totalMinTrab - totalMinEsperado;

  return {
    dados,
    diasUteis,
    diasTrab,
    diasFalta,
    diasJust,
    totalMinTrab,
    totalMinEsperado,
    totalMinNormais,
    totalMinExtras,
    saldoMin,
    jornada,
  };
}

function getRegistrosMes(idEmp, mesAno) {
  return getRegistros().filter((r) =>
    String(r.idEmpregado) === String(idEmp) && String(r.dataHora || '').startsWith(mesAno)
  );
}

// Descobre a última marcação válida e exclui justificativas do fluxo de ponto.
export function ultimoTipoHoje(idEmp, dataISO) {
  const doDia = getRegistros()
    .filter((registro) =>
      String(registro.idEmpregado) === String(idEmp) &&
      String(registro.dataHora || '').startsWith(dataISO) &&
      TIPOS_MARCACAO_PONTO.includes(registro.tipo)
    )
    .sort((a, b) => String(b.dataHora).localeCompare(String(a.dataHora)));

  return doDia[0]?.tipo || null;
}
