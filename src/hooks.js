
import { useState, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Camera } from '@capacitor/camera';
import { Filesystem } from '@capacitor/filesystem';

export function useLocalStorage(key, inicial) {
  const [valor, setValor] = useState(() => {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : inicial;
    } catch {
      return inicial;
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(valor));
  }, [key, valor]);

  return [valor, setValor];
}

export function useGeolocation() {
  const [pos, setPos] = useState(null);
  const [erro, setErro] = useState(null);

  const solicitar = useCallback(async () => {
    setErro(null);

    try {
      let coords;

      if (Capacitor.isNativePlatform()) {
        let permission = await Geolocation.checkPermissions();

        if (
          permission.location !== 'granted' &&
          permission.coarseLocation !== 'granted'
        ) {
          permission = await Geolocation.requestPermissions();
        }

        const precisaLocalizacao =
          permission.location === 'granted';

        const temLocalizacao =
          precisaLocalizacao ||
          permission.coarseLocation === 'granted';

        if (!temLocalizacao) {
          throw new Error('Permissão de localização não autorizada.');
        }

        const resultado = await Geolocation.getCurrentPosition({
          enableHighAccuracy: precisaLocalizacao,
          timeout: 30000,
          maximumAge: 0,
        });

        coords = resultado.coords;
      } else {
        if (!navigator.geolocation) {
          throw new Error('Geolocalização não suportada.');
        }

        const resultado = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 0,
          });
        });

        coords = resultado.coords;
      }

      setPos({
        lat: coords.latitude,
        lng: coords.longitude,
        acc: coords.accuracy,
      });
    } catch (error) {
      setPos(null);
      setErro(error.message || 'Não foi possível obter a localização.');
    }
  }, []);

  return { pos, erro, solicitar };
}

export function useCamera(videoRef, onCapture) {
  const [stream, setStream] = useState(null);
  const [erro, setErro] = useState(null);
  const [processandoCaptura, setProcessandoCaptura] = useState(false);

  const isNative = Capacitor.isNativePlatform();

  const iniciar = useCallback(async () => {
    setErro(null);

    // No Android, a câmera nativa será aberta somente
    // quando o funcionário tocar em Capturar Foto.
    if (isNative) return;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Câmera não disponível neste navegador.');
      }

      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      });

      setStream(s);

      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
    } catch (error) {
      setErro('Não foi possível acessar a câmera: ' + error.message);
    }
  }, [videoRef, isNative]);

  const parar = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  }, [stream]);

  const capturar = useCallback(async () => {
    setErro(null);

    if (isNative) {
      setProcessandoCaptura(true);

      try {
        const resultado = await Camera.takePhoto({
          quality: 75,
          targetWidth: 1280,
          targetHeight: 960,
          correctOrientation: true,
          includeMetadata: true,
          saveToGallery: false,
        });

        if (!resultado.uri) {
          throw new Error('A câmera não retornou o arquivo da fotografia.');
        }

        const arquivo = await Filesystem.readFile({
          path: resultado.uri,
        });

        if (typeof arquivo.data !== 'string' || !arquivo.data) {
          throw new Error('Não foi possível ler a fotografia capturada.');
        }

        const formato = resultado.metadata?.format?.toLowerCase();
        const mime = formato === 'png' ? 'image/png' : 'image/jpeg';

        const foto = `data:${mime};base64,${arquivo.data}`;

        if (onCapture) onCapture(foto);

        return foto;
      } catch (error) {
        setErro(
          'Não foi possível capturar a foto: ' +
          (error.message || 'Erro desconhecido.')
        );

        return null;
      } finally {
        setProcessandoCaptura(false);
      }
    }

    if (!videoRef.current || !videoRef.current.videoWidth) {
      setErro('A câmera ainda não está pronta. Tente novamente.');
      return null;
    }

    try {
      const canvas = document.createElement('canvas');

      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(
        videoRef.current,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const foto = canvas.toDataURL('image/jpeg', 0.75);

      if (onCapture) onCapture(foto);

      return foto;
    } catch (error) {
      setErro('Erro ao capturar a foto: ' + error.message);
      return null;
    }
  }, [videoRef, onCapture, isNative]);

  useEffect(() => {
    return () => parar();
  }, [parar]);

  return {
    stream,
    erro,
    iniciar,
    parar,
    capturar,
    processandoCaptura,
    isNative,
  };
}
