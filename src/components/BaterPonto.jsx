import React, { useRef, useEffect, useState } from 'react';
import { useGeolocation, useCamera } from '../hooks.js';
import { addAttendanceRecord } from '../data/storage.js';
import { dataLocalISO } from '../utils/datas.js';
import { ultimoTipoHoje, ehFeriado } from '../utils/calculos.js';
import { ehDiaPrevisto } from '../utils/jornada.js';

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

// Monta a área do mapa em torno das coordenadas do GPS.
// O marcador é fornecido pelo próprio mapa incorporado do OpenStreetMap.
function criarUrlMapa(lat, lng, precisao = 50) {
  const margemMetros = Math.max(180, Math.min(900, Number(precisao || 50) * 8));
  const margemLat = margemMetros / 111320;
  const fatorLongitude = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
  const margemLng = margemMetros / (111320 * fatorLongitude);

  const bbox = [
    lng - margemLng,
    lat - margemLat,
    lng + margemLng,
    lat + margemLat,
  ].map((valor) => valor.toFixed(6)).join(',');

  const params = new URLSearchParams({
    bbox,
    layer: 'mapnik',
    marker: `${lat},${lng}`,
  });

  return `https://www.openstreetmap.org/export/embed.html?${params.toString()}`;
}

function criarLinkMapaCompleto(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=18/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
}

// Bater ponto modal
export default function BaterPonto({ emp, onClose }) {
  const [foto, setFoto] = useState(null);
  const [processando, setProcessando] = useState(false);
  const [msg, setMsg] = useState('');
  const [gpsCapturadoEm, setGpsCapturadoEm] = useState(null);
  const [mapaFalhou, setMapaFalhou] = useState(false);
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
  const feriadoHoje = ehFeriado(hoje);
  const diaPrevistoHoje = emp ? ehDiaPrevisto(emp, hoje) : false;

  // Os hooks são chamados antes de qualquer retorno condicional.
  useEffect(() => {
    if (!jornadaEncerrada && diaPrevistoHoje && !feriadoHoje) iniciar();
  }, [jornadaEncerrada, diaPrevistoHoje, feriadoHoje, iniciar]);

  useEffect(() => {
    if (pos) {
      setGpsCapturadoEm(new Date());
      setMapaFalhou(false);
    } else {
      setGpsCapturadoEm(null);
    }
  }, [pos]);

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

    if (!diaPrevistoHoje) {
      setMsg('Hoje é dia de descanso conforme sua escala.');
      return;
    }

    if (feriadoHoje) {
      setMsg('Hoje é feriado. Consulte a administração sobre a escala deste dia.');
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

  // Feriados continuam exigindo orientação da administração, mesmo quando
  // o dia da semana consta na escala regular do colaborador.
  if (feriadoHoje) {
    return (
      <div className="modal-overlay">
        <div className="modal">
          <div className="modal-header">
            <h3>Bater Ponto</h3>
            <button className="btn-close" onClick={onClose}>✕</button>
          </div>
          <div className="card-info">
            <div className="info-badge holiday">🔴 {feriadoHoje.nome} - Feriado</div>
            <p>Consulte a administração caso exista plantão autorizado para este feriado.</p>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-primary" onClick={onClose}>Fechar</button>
          </div>
        </div>
      </div>
    );
  }

  // A permissão para registrar ponto vem da escala individual, não da
  // configuração geral da empresa nem do nome do dia (sábado/domingo).
  if (!diaPrevistoHoje) {
    return (
      <div className="modal-overlay">
        <div className="modal">
          <div className="modal-header">
            <h3>Bater Ponto</h3>
            <button className="btn-close" onClick={onClose}>✕</button>
          </div>
          <div className="card-info">
            <div className="info-badge holiday">🔴 Dia de descanso</div>
            <p>Hoje é dia de descanso conforme a sua escala individual. Não é necessário bater ponto.</p>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-primary" onClick={onClose}>Fechar</button>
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

  const urlMapa = pos ? criarUrlMapa(pos.lat, pos.lng, pos.acc) : null;
  const linkMapaCompleto = pos ? criarLinkMapaCompleto(pos.lat, pos.lng) : null;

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
                    <div className="camera-erro">⚠️ {camErro}</div>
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

          {/* GPS e mapa real */}
          <div className="form-group">
            <label>📍 Localização do dispositivo</label>
            <div className="gps-box">
              {!pos && !geoErro && (
                <button type="button" className="btn-secondary" onClick={solicitarGeo}>
                  📍 Obter Localização
                </button>
              )}

              {geoErro && (
                <div className="gps-erro">
                  ⚠️ {geoErro}
                  <button type="button" className="btn-secondary" onClick={solicitarGeo}>
                    Tentar novamente
                  </button>
                </div>
              )}

              {pos && (
                <div
                  className="gps-map-card"
                  style={{
                    overflow: 'hidden',
                    borderRadius: '14px',
                    border: '1px solid rgba(148, 163, 184, 0.22)',
                    background: 'linear-gradient(145deg, #12223a 0%, #1b304d 100%)',
                    color: '#f1f5f9',
                    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.22)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '14px 16px',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{ color: '#93c5fd', fontSize: '10px', fontWeight: 800, letterSpacing: '0.12em' }}>
                        MAPA DA LOCALIZAÇÃO
                      </span>
                      <strong style={{ fontSize: '14px' }}>Posição do dispositivo</strong>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={solicitarGeo}
                      disabled={processando}
                      style={{ padding: '8px 11px', fontSize: '12px', whiteSpace: 'nowrap' }}
                    >
                      ↻ Atualizar GPS
                    </button>
                  </div>

                  {!mapaFalhou ? (
                    <div style={{ position: 'relative', width: '100%', height: '260px', background: '#e8e5dc' }}>
                      <iframe
                        key={`${pos.lat}-${pos.lng}`}
                        title="Mapa da localização atual do colaborador"
                        src={urlMapa}
                        width="100%"
                        height="260"
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                        onError={() => setMapaFalhou(true)}
                        style={{ display: 'block', width: '100%', height: '260px', border: 0 }}
                      />
                    </div>
                  ) : (
                    <div
                      style={{
                        minHeight: '150px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        padding: '20px',
                        textAlign: 'center',
                        background: '#172941',
                      }}
                    >
                      <span style={{ fontSize: '28px' }}>🗺️</span>
                      <strong>Mapa temporariamente indisponível</strong>
                      <span style={{ color: '#a9b8ce', fontSize: '12px' }}>
                        O GPS foi capturado normalmente. A conexão com o mapa não altera o registro da localização.
                      </span>
                      <button type="button" className="btn-secondary" onClick={() => setMapaFalhou(false)}>
                        Tentar carregar o mapa
                      </button>
                    </div>
                  )}

                  <div style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{ color: '#a9b8ce', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Precisão do GPS
                      </span>
                      <strong style={{ fontSize: '17px' }}>±{Math.round(pos.acc)} metros</strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{ color: '#a9b8ce', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Capturado em
                      </span>
                      <strong style={{ fontSize: '13px' }}>
                        {gpsCapturadoEm
                          ? gpsCapturadoEm.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
                          : 'Agora'}
                      </strong>
                    </div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{ color: '#a9b8ce', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Coordenadas GPS
                      </span>
                      <span style={{ fontSize: '12px', color: '#e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
                        {pos.lat.toFixed(6)}, {pos.lng.toFixed(6)}
                      </span>
                    </div>
                  </div>

                  <div style={{ padding: '0 16px 14px' }}>
                    <a
                      href={linkMapaCompleto}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#93c5fd', fontSize: '12px', fontWeight: 600, textDecoration: 'none' }}
                    >
                      Abrir mapa em tela maior ↗
                    </a>
                  </div>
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
