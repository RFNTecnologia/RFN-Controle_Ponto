import { getConfig } from '../data/config.js';
import { ehDomingo, ehFeriado, ehSabado, diaUtil, todosFeriados } from '../data/feriados.js';
import { getRegistros } from '../data/storage.js';

// Re-export para compatibilidade com componentes
export { ehDomingo, ehFeriado, ehSabado, diaUtil, todosFeriados };

const TIPOS_MARCACAO_PONTO = [
  'entrada',
  'saida_intervalo',
  'volta_intervalo',
  'saida',
];

// Converte HH:MM para minutos desde 00:00
export function hmParaMinutos(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutosParaHM(min) {
  const sinal = min < 0 ? '-' : '';
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function minutosParaHoras(min) {
  const sinal = min < 0 ? '-' : '';
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sinal}${h}h${String(m).padStart(2, '0')}min`;
}

// Calcula os períodos efetivamente trabalhados, usando os registros de intervalo.
// Para registros antigos que só possuem entrada/saída, mantém o desconto automático
// do intervalo configurado, evitando descontar duas vezes os novos registros.
export function minutosTrabalhadosDia(registrosDia) {
  const CONFIG = getConfig();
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
      // Só abre um período se não houver outro período em andamento.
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

  // Compatibilidade com os registros antigos: entrada seguida de saída final,
  // sem marcações reais do intervalo, continua usando o intervalo configurado.
  if (!temMarcacaoIntervalo && totalMinutos >= 6 * 60) {
    const iniAlmoco = hmParaMinutos(CONFIG.inicioAlmoco);
    const fimAlmoco = hmParaMinutos(CONFIG.fimAlmoco);
    const almocoMinutos = Math.max(0, fimAlmoco - iniAlmoco);
    totalMinutos -= almocoMinutos;
  }

  return Math.max(0, totalMinutos);
}

// Analisa um dia: identifica falta, intervalo em andamento ou jornada concluída.
export function analisarDia(dataISO, registrosDia) {
  if (ehDomingo(dataISO)) return { tipo: 'descanso', label: 'Domingo', falta: false };

  if (ehFeriado(dataISO)) {
    const f = ehFeriado(dataISO);
    return { tipo: 'feriado', label: `Feriado: ${f?.nome || ''}`, falta: false };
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
    return { tipo: 'falta', label: 'Falta', falta: true };
  }

  if (ultimoRegistro?.tipo === 'saida_intervalo') {
    return { tipo: 'em_intervalo', label: 'Em intervalo', falta: false };
  }

  if (!temSaidaFinal) {
    return { tipo: 'sem_saida', label: 'Saída não registrada', falta: false };
  }

  return { tipo: 'ok', label: 'OK', falta: false };
}

// Retorna todos os dias do mês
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

// Estatísticas do mês
export function calcularMes(idEmp, mesAno) {
  const CONFIG = getConfig();
  const [ano, mes] = mesAno.split('-').map(Number);
  const registros = getRegistrosMes(idEmp, mesAno);
  const todasDias = diasDoMes(ano, mes - 1);
  const dados = {};

  todasDias.forEach(({ data }) => {
    const regDia = registros.filter((r) => r.dataHora.startsWith(data));
    const minTrab = minutosTrabalhadosDia(regDia);
    const status = analisarDia(data, regDia);
    dados[data] = { ...status, minutos: minTrab, registros: regDia };
  });

  // Totais
  let diasUteis = 0,
    diasTrab = 0,
    diasFalta = 0,
    diasJust = 0;
  let totalMinTrab = 0,
    totalMinEsperado = 0;
  const hoje = new Date();
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;

  todasDias.forEach(({ data }) => {
    const d = dados[data];
    if (data > hojeISO) return;
    if (diaUtil(data)) {
      diasUteis++;
      totalMinEsperado += CONFIG.jornadaDiariaMinutos;
      if (d.tipo === 'ok' || d.tipo === 'sem_saida' || d.tipo === 'em_intervalo') {
        diasTrab++;
        totalMinTrab += d.minutos;
      } else if (d.tipo === 'falta') {
        diasFalta++;
      } else if (d.tipo === 'justificado') {
        diasJust++;
      }
    }
  });

  const saldoMin = totalMinTrab - totalMinEsperado;
  return {
    dados,
    diasUteis,
    diasTrab,
    diasFalta,
    diasJust,
    totalMinTrab,
    totalMinEsperado,
    saldoMin,
  };
}

function getRegistrosMes(idEmp, mesAno) {
  return getRegistros().filter((r) =>
    r.idEmpregado === idEmp && r.dataHora.startsWith(mesAno)
  );
}

// Descobre a última marcação válida e exclui justificativas do fluxo de ponto.
export function ultimoTipoHoje(idEmp, dataISO) {
  const doDia = getRegistros()
    .filter((registro) =>
      registro.idEmpregado === idEmp &&
      String(registro.dataHora || '').startsWith(dataISO) &&
      TIPOS_MARCACAO_PONTO.includes(registro.tipo)
    )
    .sort((a, b) => String(b.dataHora).localeCompare(String(a.dataHora)));

  return doDia[0]?.tipo || null;
}
