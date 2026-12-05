
import { getConfig } from '../data/config.js';

// Jornada padrão para novos funcionários.
export function criarJornadaPadraoNova() {
    return {
        diasSemana: [1, 2, 3, 4, 5],
        entrada: '08:00',
        inicioAlmoco: '12:00',
        fimAlmoco: '13:30',
        saida: '18:00',
        jornadaDiariaMinutos: 480,
        toleranciaMinutos: 10,
    };
}

// Recupera a jornada individual.
// Funcionários antigos continuam usando a configuração anterior
// até receberem uma jornada individual.
export function obterJornada(emp) {
    const config = getConfig();
    const individual = emp?.jornada || {};

    return {
        diasSemana: Array.isArray(individual.diasSemana)
            ? [...new Set(individual.diasSemana.map(Number))]
            : [...config.diasSemana],

        entrada: individual.entrada ?? config.entrada,
        inicioAlmoco: individual.inicioAlmoco ?? config.inicioAlmoco,
        fimAlmoco: individual.fimAlmoco ?? config.fimAlmoco,
        saida: individual.saida ?? config.saida,

        jornadaDiariaMinutos: Number(
            individual.jornadaDiariaMinutos ?? config.jornadaDiariaMinutos
        ),

        toleranciaMinutos: Number(
            individual.toleranciaMinutos ?? config.toleranciaMinutos
        ),
    };
}

// Verifica se o funcionário deveria trabalhar naquela data.
export function ehDiaPrevisto(emp, dataISO) {
    const diaSemana = new Date(`${dataISO}T12:00:00`).getDay();
    return obterJornada(emp).diasSemana.includes(diaSemana);
}

// Converte HH:MM em minutos.
function hmParaMinutos(horario) {
    const [horas, minutos] = horario.split(':').map(Number);
    return horas * 60 + minutos;
}

// Calcula o tempo previsto entre entrada e saída,
// descontando o intervalo.
export function calcularMinutosPrevistos(jornada) {
    const inicio = hmParaMinutos(jornada.entrada);
    const fim = hmParaMinutos(jornada.saida);
    const pausaInicio = hmParaMinutos(jornada.inicioAlmoco);
    const pausaFim = hmParaMinutos(jornada.fimAlmoco);

    return Math.max(0, (fim - inicio) - (pausaFim - pausaInicio));
}

// Calcula o excedente previsto em relação à jornada normal.
export function calcularMinutosExtrasPrevistos(jornada) {
    return Math.max(
        0,
        calcularMinutosPrevistos(jornada) - jornada.jornadaDiariaMinutos
    );
}
