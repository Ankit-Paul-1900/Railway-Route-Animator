const formats = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

function createRecorder(Recorder, stream, track, mimeType) {
  const { width = 1920, height = 1080 } = track.getSettings?.() || {};
  // Target 12 Mbps at 1080p / 30 fps, with extra headroom for small map labels.
  const scaledRate = Math.round(12_000_000 * width * height / (1920 * 1080));
  const videoBitsPerSecond = Math.min(40_000_000, Math.max(8_000_000, scaledRate));
  const options = mimeType ? { mimeType } : {};
  try {
    return new Recorder(stream, { ...options, videoBitsPerSecond });
  } catch (error) {
    console.warn("Custom recording bitrate unavailable, using browser bitrate", error);
    return new Recorder(stream, options);
  }
}

function downloadRecording(chunks, recorderType) {
  const type = chunks.find(chunk => chunk.type)?.type || recorderType;
  const subtype = type.split(";")[0].toLowerCase().split("/")[1];
  const aliases = { quicktime: "mov", "x-matroska": "mkv", "x-msvideo": "avi", ogg: "ogv" };
  const extension = aliases[subtype] || subtype;
  const link = document.createElement("a");
  link.download = "railway-route-recording" + (extension ? "." + extension : "");
  const url = URL.createObjectURL(new Blob(chunks, { type }));
  try {
    link.href = url;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function recordMap(sessionRef, mapAreaRef, setIsRecording, notify) {
  if (sessionRef.current) return;
  const Recorder = window.MediaRecorder;
  if (!navigator.mediaDevices?.getDisplayMedia || !Recorder) {
    notify("Screen recording is unavailable. Use HTTPS and a browser with screen capture and recording support.");
    return;
  }

  // Reserve the session before opening the picker, through the last dataavailable event.
  const chunks = [];
  let stream, track, recorder, recordingType;
  const session = { stop, dispose };
  sessionRef.current = session;

  function dispose() {
    if (sessionRef.current !== session) return;
    sessionRef.current = null;
    track?.removeEventListener("ended", stop);
    if (recorder) {
      recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
      if (recorder.state !== "inactive") {
        try { recorder.stop(); } catch (error) { console.error("Recorder cleanup failed", error); }
      }
    }
    stream?.getTracks().forEach(item => item.stop());
    chunks.length = 0;
  }

  function finish(message) {
    if (sessionRef.current !== session) return;
    dispose();
    setIsRecording(false);
    if (message) notify(message);
  }

  function stop() {
    if (!recorder) return finish("Screen sharing ended before recording started.");
    if (recorder.state === "inactive") return;
    try {
      recorder.stop();
    } catch (error) {
      console.error("Could not stop recording", error);
      finish("Could not finish the recording.");
    }
  }

  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 30, max: 30 },
        resizeMode: { ideal: "none" },
        displaySurface: "browser"
      },
      audio: false,
      preferCurrentTab: true
    });
    if (sessionRef.current !== session) {
      stream.getTracks().forEach(item => item.stop());
      return;
    }
    track = stream.getVideoTracks()[0];
    if (!track || track.readyState === "ended") return stop();
    track.addEventListener("ended", stop, { once: true });

    let cropped = false;
    if (mapAreaRef.current && window.CropTarget?.fromElement && track.cropTo) {
      try {
        const target = await window.CropTarget.fromElement(mapAreaRef.current);
        if (sessionRef.current !== session) return;
        await track.cropTo(target);
        cropped = true;
      } catch (error) {
        console.warn("Map cropping failed, using the full shared surface", error);
      }
    }
    if (sessionRef.current !== session) return;
    if (track.readyState === "ended") return stop();

    const mimeType = formats.find(type => Recorder.isTypeSupported?.(type));
    recorder = createRecorder(Recorder, stream, track, mimeType);
    recorder.ondataavailable = ({ data }) => {
      if (data?.size) chunks.push(data);
    };
    recorder.onerror = event => {
      console.error("MediaRecorder failed", event.error || event);
      finish("Recording failed. Please try again.");
    };
    recorder.onstop = () => {
      if (!chunks.length) return finish("No video was captured. Try recording for longer.");
      try {
        downloadRecording(chunks, recorder.mimeType || recordingType);
        finish();
      } catch (error) {
        console.error("Recording download failed", error);
        finish("Could not download the recorded video.");
      }
    };
    recorder.start(1000);
    recordingType = recorder.mimeType || mimeType || "";
    setIsRecording(true);
    if (!cropped) notify("Map-only capture unavailable. Recording the entire shared tab, window or screen.");
  } catch (error) {
    if (sessionRef.current !== session) return;
    console.error(stream ? "Recording setup failed" : "Screen sharing failed", error);
    if (stream) return finish("Could not start video recording. Try another browser or capture source.");
    if (error.name === "AbortError") return finish("Screen sharing was cancelled or interrupted.");
    if (error.name === "NotAllowedError") return finish("Screen sharing was cancelled or denied. Allow sharing to record.");
    if (error.name === "NotReadableError") return finish("Cannot access the selected screen. Check system screen recording permissions.");
    finish("Could not share your screen. Try selecting another tab or window.");
  }
}
