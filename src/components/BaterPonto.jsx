import React, { useState, useRef, useEffect } from 'react';
import { useGeolocation } from '../hooks.js';
import { useCamera } from '../hooks.js';
import { getConfig } from '../data/config.js';
import { addRegistro, addAttendanceRecord } from '../data/storage.js';
import { dataLocalISO } from '../utils/datas.js';
import {
  ultimoTipoHoje,
  ehDomingo,
  ehSabado,
  ehFeriado,
  diaUtil,
} from '../utils/calculos.js';

// Bater ponto modal
export default function BaterPonto({ emp, onClose }) {
  const [tipo, setTipo] = useState('entrada');
  const [justificativa, setJustificativa] = useState('');
  const [foto, setFoto] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [msg, setMsg] = useState('');
  const [mostrarCamera, setMostrarCamera] = useState(true);
  const videoRef = useRef(null);

  const { pos, erro: geoErro, solicitar: solicitarGeo } = useGeolocation();
  const {
    stream,
    erro: camErro,
    iniciar,
    parar,
    capturar,
    processandoCaptura,
    isNative,
  } = useCamera(videoRef, (f) => setFoto(f));

  const hoje = dataLocalISO();
  const ultimo = emp ? ultimoTipoHoje(emp.id, hoje) : null;
  const isFeriado = ehFeriado(hoje);
  const isDomingo = ehDomingo(hoje);
  const isSabado = ehSabado(hoje);
  const CONFIG = getConfig();

  // Os hooks precisam ser chamados antes de qualquer retorno condicional.
  useEffect(() => {
    if (ultimo === 'entrada') setTipo('saida');
    else if (ultimo === 'saida' || ultimo === null) setTipo('entrada');
  }, [ultimo]);

  useEffect(() => {
    if (mostrarCamera) iniciar();
    return () => parar();
  }, [mostrarCamera]);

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

  if (!diaUtil(hoje) && !isFeriado && !isDomingo) {
    // sábado sem expediente configurado
  }

  const handleCapturar = async () => {
    const f = await capturar();

    if (f) {
      setFoto(f);
      setMsg('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setProcessando(true);

    try {
      let resultado;

      if (tipo === 'justificativa') {
        // Mantém o fluxo antigo de justificativas.
        resultado = await addRegistro({
          idEmpregado: emp.id,
          tipo,
          dataHora: new Date().toISOString(),
          localizacao: pos || null,
          foto,
          justificativa,
          dispositivo: navigator.userAgent,
        });

        setMsg('Justificativa registrada com sucesso!');
      } else {
        // Entrada e saída passam pelo registro oficial com NSR.
        resultado = await addAttendanceRecord({
          employeeId: emp.id,
          tipo,
          localizacao: pos,
          fotoDataUrl: foto,
          dispositivo: navigator.userAgent,
        });

        setMsg(`Ponto registrado com sucesso! NSR ${resultado.nsr}.`);
      }

      setTimeout(() => onClose(), 1500);
    } catch (error) {
      setMsg(error?.message || 'Não foi possível registrar o ponto.');
    } finally {
      setProcessando(false);
    }
  };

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

          {/* Tipo de registro */}
          <div className="form-group">
            <label>Tipo de Registro</label>
            <div className="btn-group">
              {['entrada', 'saida', 'justificativa'].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn-radio ${tipo === t ? 'active' : ''}`}
                  onClick={() => { setTipo(t); if (t === 'justificativa') setJustificativa(''); }}
                >
                  {t === 'entrada' ? '🟢 Entrada' : t === 'saida' ? '🔴 Saída' : '📝 Justificativa'}
                </button>
              ))}
            </div>
          </div>

          {/* Justificativa */}
          {tipo === 'justificativa' && (
            <div className="form-group">
              <label>Motivo da Justificativa</label>
              <select
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                required
              >
                <option value="">Selecione...</option>
                <option value="Atestado médico">Atestado médico</option>
                <option value="Atestado odontológico">Atestado odontológico</option>
                <option value="Licença maternidade/paternidade">Licença maternidade/paternidade</option>
                <option value="Falta justificada">Falta justificada</option>
                <option value="Compensação de horas">Compensação de horas</option>
                <option value="Outro">Outro</option>
              </select>
            </div>
          )}

          {/* Câmera */}
          <div className="form-group">
            <label>📸 Foto de Confirmação (obrigatória)</label>
            <div className="camera-box">
              {mostrarCamera && !foto && (
                <>
                  {isNative ? (
                    <p>
                      Toque em Capturar Foto para abrir a câmera do celular.
                    </p>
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
              {!foto ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCapturar}
                  disabled={processandoCaptura}
                >
                  {processandoCaptura ? 'Abrindo câmera...' : '📸 Capturar Foto'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleCapturar}
                    disabled={processandoCaptura}
                  >
                    {processandoCaptura ? 'Abrindo câmera...' : '📸 Capturar Foto'}
                  </button>
                  <span className="text-muted">✓ Foto capturada</span>
                </>
              )}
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
              {processando ? 'Registrando...' : '✅ Confirmar Ponto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
