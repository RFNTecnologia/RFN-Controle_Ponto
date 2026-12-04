import React, { useRef, useEffect, useState } from 'react';
import { useGeolocation } from '../hooks.js';
import { useCamera } from '../hooks.js';
import { getConfig } from '../data/config.js';
import { addAttendanceRecord } from '../data/storage.js';
import { dataLocalISO } from '../utils/datas.js';
import {
  ultimoTipoHoje,
  ehDomingo,
  ehSabado,
  ehFeriado,
} from '../utils/calculos.js';

const ETAPAS_PONTO = [
  { value: 'entrada', label: '🟢 Entrada', descricao: 'Início da jornada de trabalho.' },
  { value: 'saida_intervalo', label: '🟠 Saída para intervalo', descricao: 'Registre quando sair para o intervalo.' },
  { value: 'volta_intervalo', label: '🔵 Volta do intervalo', descricao: 'Registre quando retornar do intervalo.' },
  { value: 'saida', label: '🔴 Saída final', descricao: 'Encerra a jornada de trabalho do dia.' },
];

const PROXIMA_ETAPA = {
  entrada: 'saida_intervalo',
  saida_intervalo: 'volta_intervalo',
  volta_intervalo: 'saida',
  saida: null,
};

// Bater ponto modal
export default function BaterPonto({ emp, onClose }) {
  const [foto, setFoto] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [msg, setMsg] = useState('');
  const videoRef = useRef(null);

  const { pos, erro: geoErro, solicitar: solicitarGeo } = useGeolocation();
  const {
    erro: camErro,
    iniciar,
    capturar,
    processandoCaptura,
    isNative,
  } = useCamera(videoRef, (f) => setFoto(f));

  const hoje = dataLocalISO();
  const ultimo = emp ? ultimoTipoHoje(emp.id, hoje) : null;
  const proximaMarcacao = ultimo === null ? 'entrada' : (PROXIMA_ETAPA[ultimo] ?? null);
  const jornadaEncerrada = proximaMarcacao === null;
  const etapaAtual = ETAPAS_PONTO.find((etapa) => etapa.value === proximaMarcacao);
  const isFeriado = ehFeriado(hoje);
  const isDomingo = ehDomingo(hoje);
  const isSabado = ehSabado(hoje);
  const CONFIG = getConfig();

  // Os hooks são chamados antes de qualquer retorno condicional.
  useEffect(() => {
    if (!jornadaEncerrada) iniciar();
  }, [jornadaEncerrada, iniciar]);

  const handleCapturar = async () => {
    const f = await capturar();

    if (f) {
      setFoto(f);
      setMsg('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!proximaMarcacao || jornadaEncerrada) {
      setMsg('A jornada de hoje já foi encerrada.');
      return;
    }

    if (!foto || !pos) {
      setMsg('Capture a foto e obtenha a localização antes de confirmar.');
      return;
    }

    setProcessando(true);
    setMsg('');

    try {
      const resultado = await addAttendanceRecord({
        employeeId: emp.id,
        tipo: proximaMarcacao,
        localizacao: pos,
        fotoDataUrl: foto,
        dispositivo: navigator.userAgent,
      });

      const nomeEtapa = etapaAtual?.label.replace(/^\S+\s/, '') || 'Ponto';
      setMsg(`${nomeEtapa} registrada com sucesso! NSR ${resultado.nsr}.`);
      setTimeout(() => onClose(), 1500);
    } catch (error) {
      setMsg(error?.message || 'Não foi possível registrar o ponto.');
    } finally {
      setProcessando(false);
    }
  };

  if (isSabado && !CONFIG.diasSemana.includes(6)) {
    return (
      <div className="modal-overlay">
        <div className="modal">
          <div className="modal-header">
            <h3>Bater Ponto</h3>
            <button className="btn-close" onClick={onClose}>✕</button>
          </div>
          <div className="card-info">
            <div className="info-badge holiday">🔴 Sábado - Sem expediente configurado</div>
            <p>Não é necessário bater ponto neste dia.</p>
          </div>
        </div>
      </div>
    );
  }

  if (isDomingo || isFeriado) {
    return (
      <div className="modal-overlay">
        <div className="modal">
          <div className="modal-header">
            <h3>Bater Ponto</h3>
            <button className="btn-close" onClick={onClose}>✕</button>
          </div>
          <div className="card-info">
            <div className="info-badge holiday">
              {isDomingo ? '🔴 Domingo - Descanso' : `🔴 ${isFeriado.nome} - Feriado`}
            </div>
            <p>Hoje não é dia útil. Não é necessário bater ponto.</p>
          </div>
        </div>
      </div>
    );
  }

  if (jornadaEncerrada) {
    return (
      <div className="modal-overlay">
        <div className="modal modal-lg">
          <div className="modal-header">
            <h3>🎯 Bater Ponto</h3>
            <button className="btn-close" onClick={onClose}>✕</button>
          </div>
          <div className="card-info">
            <div className="info-badge holiday">✅ Jornada concluída</div>
            <p>As quatro marcações de hoje já foram registradas. Sua jornada está encerrada.</p>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-primary" onClick={onClose}>Fechar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-lg">
        <div className="modal-header">
          <h3>🎯 Bater Ponto</h3>
          <button className="btn-close" onClick={onClose}>✕</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Colaborador</label>
            <div className="readonly-field">{emp?.nome}</div>
          </div>

          <div className="form-group">
            <label>Data e Hora Atual</label>
            <div className="readonly-field">
              {new Date().toLocaleString('pt-BR', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </div>
          </div>

          {/* Sequência de quatro marcações */}
          <div className="form-group">
            <label>Sequência diária de ponto</label>
            <div className="btn-group">
              {ETAPAS_PONTO.map((etapa) => (
                <button
                  key={etapa.value}
                  type="button"
                  className={`btn-radio ${proximaMarcacao === etapa.value ? 'active' : ''}`}
                  disabled={etapa.value !== proximaMarcacao || processando}
                  aria-current={etapa.value === proximaMarcacao ? 'step' : undefined}
                >
                  {etapa.label}
                </button>
              ))}
            </div>
            <div className="text-muted">
              Próxima marcação: <strong>{etapaAtual?.label}</strong>. {etapaAtual?.descricao}
            </div>
          </div>

          {/* Câmera */}
          <div className="form-group">
            <label>📸 Foto de Confirmação (obrigatória)</label>
            <div className="camera-box">
              {!foto && (
                <>
                  {isNative ? (
                    <p>Toque em Capturar Foto para abrir a câmera do celular.</p>
                  ) : (
                    <video ref={videoRef} autoPlay playsInline muted />
                  )}

                  {camErro && (
                    <div className="camera-erro">
                      ⚠️ {camErro}
                    </div>
                  )}
                </>
              )}
              {foto && (
                <div className="foto-preview">
                  <img src={foto} alt="Foto capturada" />
                </div>
              )}
            </div>
            <div className="camera-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCapturar}
                disabled={processandoCaptura || processando}
              >
                {processandoCaptura ? 'Abrindo câmera...' : foto ? '📸 Tirar outra foto' : '📸 Capturar Foto'}
              </button>
              {foto && <span className="text-muted">✓ Foto capturada</span>}
            </div>
          </div>

          {/* GPS */}
          <div className="form-group">
            <label>📍 Localização</label>
            <div className="gps-box">
              {!pos && !geoErro && (
                <button type="button" className="btn-secondary" onClick={solicitarGeo}>
                  📍 Obter Localização
                </button>
              )}
              {geoErro && <div className="gps-erro">⚠️ {geoErro}</div>}
              {pos && (
                <div className="gps-ok">
                  <span>✓ Localização capturada</span>
                  <span className="text-muted">
                    {pos.lat.toFixed(6)}, {pos.lng.toFixed(6)}
                  </span>
                  {pos.acc && <span className="text-muted"> (±{Math.round(pos.acc)}m)</span>}
                </div>
              )}
            </div>
          </div>

          {msg && <div className="success-msg">{msg}</div>}

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={processando || !foto || !pos}>
              {processando ? 'Registrando...' : `✅ Confirmar ${etapaAtual?.label.replace(/^\S+\s/, '') || 'Ponto'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
