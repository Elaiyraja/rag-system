import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Activity, LayoutDashboard, Users, FileText, HeartPulse, CalendarDays, Search, Plus, UploadCloud, AlertTriangle, Clock3, Trash2, ChevronRight, Stethoscope, Moon, Brain, Footprints, Heart, X, Bot, Mic, Send, Volume2, VolumeX, LogOut } from "lucide-react";
import "./style.css";
import "./navigation.css";
import "./assistant.css";
import "./privacy.css";

function emptyAssessmentForm() {
  return {abdominal:false, leg:false, headache:false, sleep:false, fatigue:false, irregular:false, periodPain:false, pain:3, duration:"today", worsening:"no", severe:"no", fainting:"no", breathing:"no", notes:""};
}

async function requestPrivateData(apiUrl, token, method = "GET", body) {
  const response = await fetch(apiUrl || "/api/records", {
    method,
    headers:{
      authorization:`Bearer ${token}`,
      ...(body ? {"content-type":"application/json"} : {})
    },
    ...(body ? {body:JSON.stringify(body)} : {})
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The private records service returned an invalid response.");
  }
  if (!response.ok) throw new Error(data.error || "Private records could not be loaded or saved.");
  return data;
}

function assess(data) {
  const symptoms = [];
  if (data.abdominal) symptoms.push("Abdominal / stomach pain");
  if (data.leg) symptoms.push("Leg pain");
  if (data.headache) symptoms.push("Headache");
  if (data.sleep) symptoms.push("Sleep difficulty");
  if (data.fatigue) symptoms.push("Fatigue");
  if (data.irregular) symptoms.push("Irregular periods");
  if (data.periodPain) symptoms.push("Period-related pain");

  const urgent = data.severe === "yes" || data.fainting === "yes" || data.breathing === "yes";
  const high = data.pain >= 8 || data.duration === "more" || data.worsening === "yes";
  const moderate = data.pain >= 4 || symptoms.length >= 3 || data.sleep === true;
  let level = urgent ? "red" : high ? "red" : moderate ? "yellow" : "green";
  let score = urgent ? 7 : high ? 6 : moderate ? 3 : 1;
  let label = level === "red" ? "Urgent assessment" : level === "yellow" ? "Clinician review advised" : "Lower urgency";
  let advice = level === "red"
    ? "Seek urgent medical assessment now. If symptoms are severe or rapidly worsening, contact local emergency services."
    : level === "yellow"
    ? "Arrange a healthcare professional review, especially if symptoms persist, recur, or affect daily activities."
    : "No urgent warning was selected. Monitor symptoms and seek medical advice if they persist, recur, or worsen.";
  return { symptoms, level, score, label, advice };
}

function App() {
  const [patients, setPatients] = useState([]);
  const [active, setActive] = useState(null);
  const [idToken, setIdToken] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [googleClientId, setGoogleClientId] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || "");
  const [identityConfigLoading, setIdentityConfigLoading] = useState(!import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim());
  const [identityError, setIdentityError] = useState("");
  const [recordsError, setRecordsError] = useState("");
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [assessmentSaving, setAssessmentSaving] = useState(false);
  const googleButtonRef = useRef(null);
  const idTokenRef = useRef("");
  const [activeNav, setActiveNav] = useState("overview");
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState([]);
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantMessages, setAssistantMessages] = useState([{
    id:"welcome",
    role:"assistant",
    text:"Ask about the built-in educational demo notes. I don't access uploaded documents or provide medical advice."
  }]);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState("");
  const [voiceNotice, setVoiceNotice] = useState("");
  const [voiceReplies, setVoiceReplies] = useState(true);
  const [listening, setListening] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const audioStreamRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const offlineFallbackRef = useRef(false);
  const recordingTimerRef = useRef(null);
  const speechWorkerRef = useRef(null);
  const [showForm, setShowForm] = useState(false);
  const [result, setResult] = useState(null);
  const [form, setForm] = useState(emptyAssessmentForm);
  const [newPatient, setNewPatient] = useState({name:"", age:"", sex:"Female"});
  const filtered = patients.filter(p => p.name.toLowerCase().includes(query.toLowerCase()) || p.code.toLowerCase().includes(query.toLowerCase()));
  const update = (key, value) => setForm(old => ({...old, [key]:value}));
  const assessment = result || {level:"green", score:1, label:"No assessment yet", advice:"Enter symptoms to view a demo urgency indication.", symptoms:[]};
  const hostedAssistantUrl = import.meta.env.VITE_ASSISTANT_API_URL?.trim() || "";
  const privateDataApiUrl = import.meta.env.VITE_DATA_API_URL?.trim() || "";
  const isPagesBuild = import.meta.env.BASE_URL === "/rag-system/";
  const authConfigApiUrl = import.meta.env.VITE_AUTH_CONFIG_URL?.trim()
    || (isPagesBuild ? "https://rag-system-lyart-xi.vercel.app/api/config" : "/api/config");
  const usesHostedAssistant = Boolean(hostedAssistantUrl) || (import.meta.env.PROD && !isPagesBuild);
  function navigateTo(section) {
    setActiveNav(section);
    document.getElementById(section)?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  const canListen = typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

  useEffect(() => {
    if (googleClientId) {
      setIdentityConfigLoading(false);
      return undefined;
    }
    let disposed = false;
    async function loadGoogleClientId() {
      setIdentityConfigLoading(true);
      setIdentityError("");
      try {
        const response = await fetch(authConfigApiUrl, {headers:{accept:"application/json"}});
        let data;
        try {
          data = await response.json();
        } catch {
          throw new Error("The sign-in configuration service returned an invalid response.");
        }
        if (!response.ok) throw new Error(data.error || "Google sign-in configuration could not be loaded.");
        const clientId = typeof data.googleClientId === "string" ? data.googleClientId.trim() : "";
        if (!clientId) throw new Error("Google sign-in configuration did not include a client ID.");
        if (!disposed) setGoogleClientId(clientId);
      } catch (error) {
        if (!disposed) setIdentityError(error.message || "Google sign-in configuration could not be loaded.");
      } finally {
        if (!disposed) setIdentityConfigLoading(false);
      }
    }
    void loadGoogleClientId();
    return () => {
      disposed = true;
    };
  }, [googleClientId, authConfigApiUrl]);

  useEffect(() => {
    if (!googleClientId) return undefined;
    let disposed = false;
    const renderGoogleButton = () => {
      if (disposed || !window.google?.accounts?.id || !googleButtonRef.current) return;
      window.google.accounts.id.initialize({
        client_id:googleClientId,
        callback:response => {
          if (response.credential) {
            setIdentityError("");
            idTokenRef.current = response.credential;
            setIdToken(response.credential);
          } else {
            setIdentityError("Google did not return a sign-in credential. Please try again.");
          }
        },
        auto_select:false
      });
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        type:"standard",
        theme:"outline",
        size:"large",
        text:"signin_with",
        shape:"pill",
        width:320
      });
    };
    let script = document.querySelector('script[data-google-identity]');
    if (!script) {
      script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.dataset.googleIdentity = "true";
      document.head.appendChild(script);
    }
    if (window.google?.accounts?.id) {
      renderGoogleButton();
    } else {
      script.addEventListener("load", renderGoogleButton);
      script.addEventListener("error", () => {
        if (!disposed) setIdentityError("Google sign-in could not load. Check your connection and try again.");
      }, {once:true});
    }
    return () => {
      disposed = true;
      script.removeEventListener("load", renderGoogleButton);
    };
  }, [googleClientId, !idToken]);

  useEffect(() => {
    if (!idToken) return undefined;
    let disposed = false;
    async function loadPrivateRecords() {
      setRecordsLoading(true);
      setRecordsError("");
      try {
        const data = await requestPrivateData(privateDataApiUrl, idToken);
        if (disposed || idTokenRef.current !== idToken) return;
        const records = data.records || [];
        setAccountEmail(data.account?.email || "");
        setPatients(records);
        setActive(records[0] || null);
        const savedAssessment = records[0]?.assessment;
        setForm(savedAssessment ? {...emptyAssessmentForm(), ...savedAssessment} : emptyAssessmentForm());
        setResult(savedAssessment ? assess(savedAssessment) : null);
      } catch (error) {
        if (!disposed && idTokenRef.current === idToken) setRecordsError(error.message || "Private records could not be loaded.");
      } finally {
        if (!disposed && idTokenRef.current === idToken) setRecordsLoading(false);
      }
    }
    void loadPrivateRecords();
    return () => {
      disposed = true;
    };
  }, [idToken, privateDataApiUrl]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    if (recordingTimerRef.current) clearTimeout(recordingTimerRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    audioStreamRef.current?.getTracks().forEach(track => track.stop());
    speechWorkerRef.current?.terminate();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  async function askAssistant(e) {
    e.preventDefault();
    const question = assistantQuestion.trim();
    if (!question || assistantLoading) return;
    if (isPagesBuild && !hostedAssistantUrl) {
      setAssistantError("The public assistant backend is not configured yet. Deploy the Vercel API, then add VITE_ASSISTANT_API_URL to the GitHub Actions repository variables.");
      return;
    }

    setAssistantMessages(old => [...old, {id:Date.now()+Math.random(), role:"user", text:question}]);
    setAssistantQuestion("");
    setAssistantError("");
    setAssistantLoading(true);
    try {
      const response = await fetch(hostedAssistantUrl || "/api/assistant", {
        method:"POST",
        headers:{"content-type":"application/json"},
        body:JSON.stringify({question})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The assistant could not answer.");
      const answer = {id:Date.now()+Math.random(), role:"assistant", text:data.answer, sources:data.sources || []};
      setAssistantMessages(old => [...old, answer]);
      if (voiceReplies && canSpeak) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new window.SpeechSynthesisUtterance(answer.text));
      }
    } catch (error) {
      setAssistantError(error.message || "The assistant could not answer.");
    } finally {
      setAssistantLoading(false);
    }
  }

  function stopRecording(saveAudio) {
    const recorder = recorderRef.current;
    if (!recorder) return Promise.resolve(null);
    if (recordingTimerRef.current) {
      clearTimeout(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    const finish = () => {
      const blob = saveAudio && recordedChunksRef.current.length
        ? new Blob(recordedChunksRef.current, {type:recorder.mimeType || "audio/webm"})
        : null;
      recorderRef.current = null;
      recordedChunksRef.current = [];
      audioStreamRef.current?.getTracks().forEach(track => track.stop());
      audioStreamRef.current = null;
      return blob;
    };

    if (recorder.state === "inactive") return Promise.resolve(finish());
    return new Promise(resolve => {
      recorder.addEventListener("stop", () => resolve(finish()), {once:true});
      recorder.stop();
    });
  }

  function getSpeechWorker() {
    if (!speechWorkerRef.current) {
      const worker = new Worker(new URL("./speechWorker.js", import.meta.url), {type:"module"});
      worker.addEventListener("message", event => {
        const message = event.data;
        if (message.type === "progress") {
          setVoiceNotice(message.text);
        } else if (message.type === "result") {
          const transcript = message.text.trim();
          if (transcript) {
            setAssistantQuestion(old => `${old}${old ? " " : ""}${transcript}`);
            setVoiceNotice("Offline transcription ready. Review it, then tap Ask.");
          } else {
            setVoiceNotice("No speech was detected. Try again or type your question.");
          }
          setVoiceProcessing(false);
        } else if (message.type === "error") {
          setVoiceNotice(`Offline transcription failed: ${message.error}`);
          setVoiceProcessing(false);
        }
      });
      worker.addEventListener("error", event => {
        setVoiceNotice(`Offline transcription worker failed: ${event.message}`);
        setVoiceProcessing(false);
        speechWorkerRef.current = null;
      });
      speechWorkerRef.current = worker;
    }
    return speechWorkerRef.current;
  }

  async function transcribeOfflineRecording() {
    let audio;
    try {
      audio = await stopRecording(true);
      recognitionRef.current?.abort();
      recognitionRef.current = null;
      offlineFallbackRef.current = false;
      setListening(false);
      if (!audio || !audio.size) {
        setVoiceNotice("No audio was captured. Tap the microphone and try again.");
        return;
      }

      const AudioContextType = window.AudioContext || window.webkitAudioContext;
      const OfflineAudioContextType = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!AudioContextType || !OfflineAudioContextType) {
        throw new Error("This browser cannot prepare audio for local transcription.");
      }

      setVoiceProcessing(true);
      setVoiceNotice("Preparing audio for on-device transcription…");
      const decoder = new AudioContextType();
      try {
        const decoded = await decoder.decodeAudioData(await audio.arrayBuffer());
        if (decoded.duration > 30) {
          throw new Error("Keep voice questions under 30 seconds.");
        }
        const sampleCount = Math.ceil(decoded.duration * 16000);
        const offlineContext = new OfflineAudioContextType(1, sampleCount, 16000);
        const source = offlineContext.createBufferSource();
        source.buffer = decoded;
        source.connect(offlineContext.destination);
        source.start(0);
        const resampled = await offlineContext.startRendering();
        const samples = resampled.getChannelData(0).slice();
        getSpeechWorker().postMessage({type:"transcribe", audio:samples.buffer}, [samples.buffer]);
      } finally {
        await decoder.close();
      }
    } catch (error) {
      setVoiceProcessing(false);
      setVoiceNotice(`Offline transcription failed: ${error.message}`);
    }
  }

  async function toggleListening() {
    if (listening) {
      if (offlineFallbackRef.current) {
        await transcribeOfflineRecording();
      } else {
        recognitionRef.current?.stop();
        setVoiceNotice("Finishing browser speech recognition…");
      }
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceNotice("Voice input is not supported in this browser. You can type your question instead.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = event => {
      const transcript = event.results[0][0].transcript.trim();
      if (transcript) setAssistantQuestion(old => `${old}${old ? " " : ""}${transcript}`);
      setVoiceNotice(transcript ? "Voice input ready. Review it, then tap Ask." : "");
      offlineFallbackRef.current = false;
      void stopRecording(false);
    };
    recognition.onerror = event => {
      if (event.error === "network" && recorderRef.current) {
        offlineFallbackRef.current = true;
        setVoiceNotice("Browser speech service is offline. Speak, then tap Stop to transcribe on this device. The first fallback use downloads a speech model.");
        return;
      }
      setListening(false);
      void stopRecording(false);
      setVoiceNotice(event.error === "not-allowed"
        ? "Microphone access was denied. Allow microphone access in your browser settings to use voice input."
        : event.error === "network"
        ? "Browser speech service is unavailable and local recording could not start. Check your connection or type your question."
        : `Voice input failed (${event.error}). You can type your question instead.`);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      if (!offlineFallbackRef.current) {
        setListening(false);
        void stopRecording(false);
      }
    };
    recognitionRef.current = recognition;
    setListening(true);
    setVoiceStarting(true);
    offlineFallbackRef.current = false;
    setVoiceNotice("Starting microphone…");
    try {
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
        const stream = await navigator.mediaDevices.getUserMedia({audio:true});
        audioStreamRef.current = stream;
        recordedChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorder.addEventListener("dataavailable", event => {
          if (event.data.size) recordedChunksRef.current.push(event.data);
        });
        recorderRef.current = recorder;
        recorder.start();
        recordingTimerRef.current = setTimeout(() => {
          if (offlineFallbackRef.current) {
            void transcribeOfflineRecording();
          } else {
            recognitionRef.current?.stop();
            setVoiceNotice("The 30-second recording limit was reached. Finishing voice input…");
          }
        }, 30000);
      }
      recognition.start();
      setVoiceNotice("Listening… speak now.");
    } catch (error) {
      recognitionRef.current = null;
      setListening(false);
      offlineFallbackRef.current = false;
      void stopRecording(false);
      setVoiceNotice(`Could not start voice input: ${error.message}`);
    } finally {
      setVoiceStarting(false);
    }
  }

  function toggleVoiceReplies() {
    if (voiceReplies && canSpeak) window.speechSynthesis.cancel();
    setVoiceReplies(old => !old);
    if (!voiceReplies && !canSpeak) setVoiceNotice("Spoken responses are not supported in this browser.");
  }

  async function addPatient(e) {
    e.preventDefault();
    if (!newPatient.name.trim() || !newPatient.age) return;
    const requestToken = idTokenRef.current;
    setRecordsError("");
    try {
      const data = await requestPrivateData(privateDataApiUrl, requestToken, "POST", newPatient);
      if (idTokenRef.current !== requestToken) return;
      const p = data.record;
      setPatients(old => [p,...old]);
      setActive(p);
      setForm(emptyAssessmentForm());
      setNewPatient({name:"",age:"",sex:"Female"});
      setShowForm(false);
      setResult(null);
    } catch (error) {
      if (idTokenRef.current === requestToken) setRecordsError(error.message || "Patient record could not be saved.");
    }
  }
  async function saveAssessment() {
    if (!active || assessmentSaving) return;
    const requestToken = idTokenRef.current;
    const recordId = active.id;
    setAssessmentSaving(true);
    setRecordsError("");
    try {
      await requestPrivateData(privateDataApiUrl, requestToken, "PATCH", {recordId, assessment:form});
      if (idTokenRef.current !== requestToken) return;
      const savedAssessment = {...form};
      setPatients(old => old.map(patient => patient.id === recordId ? {...patient, assessment:savedAssessment} : patient));
      setActive(old => old?.id === recordId ? {...old, assessment:savedAssessment} : old);
      setResult(assess(savedAssessment));
    } catch (error) {
      if (idTokenRef.current === requestToken) setRecordsError(error.message || "Assessment could not be saved.");
    } finally {
      setAssessmentSaving(false);
    }
  }
  function signOut() {
    window.google?.accounts?.id?.disableAutoSelect();
    idTokenRef.current = "";
    setIdToken("");
    setAccountEmail("");
    setPatients([]);
    setActive(null);
    setFiles([]);
    setQuery("");
    setShowForm(false);
    setNewPatient({name:"", age:"", sex:"Female"});
    setAssistantQuestion("");
    setForm(emptyAssessmentForm());
    setResult(null);
    setRecordsError("");
    setAssistantMessages([{
      id:"welcome",
      role:"assistant",
      text:"Ask about the built-in educational demo notes. I don't access uploaded documents or provide medical advice."
    }]);
  }
  function handleFiles(e) {
    const picked = Array.from(e.target.files || []).map(f => ({id:Date.now()+Math.random(), name:f.name, size:(f.size/1024).toFixed(0)+" KB", type:f.type || "Document"}));
    setFiles(old => [...old,...picked]);
    e.target.value = "";
  }

  if (!idToken) {
    return <main className="auth-page">
      <section className="auth-card">
        <div className="brand-mark auth-brand"><HeartPulse size={25}/></div>
        <p className="eyebrow">CARESPHERE PRIVATE WORKSPACE</p>
        <h1>Sign in to your account</h1>
        <p className="auth-description">Patient records are kept separate by the verified Google account that created them. Sign in to view or add this account's records.</p>
        <div ref={googleButtonRef} className="google-signin-button"/>
        {identityConfigLoading&&<p className="auth-description" role="status">Loading Google sign-in…</p>}
        {identityError&&<p className="auth-error" role="alert">{identityError}</p>}
        <div className="auth-privacy"><AlertTriangle size={16}/><span>MongoDB stores records remotely; this is not local-only processing. Google sign-in restricts access through the app but does not make this demo suitable for real patient data. Do not enter real health information.</span></div>
      </section>
    </main>;
  }

  if (recordsLoading) {
    return <main className="auth-page"><section className="auth-card" role="status"><div className="loading-dot"/> Loading private records for this account…</section></main>;
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><HeartPulse size={23}/></div><div><b>CareSphere</b><small>CLINICAL WORKSPACE</small></div></div>
      <div className="side-label">WORKSPACE</div>
      <button className={"nav "+(activeNav==="overview"?"active":"")} aria-current={activeNav==="overview"?"page":undefined} onClick={()=>navigateTo("overview")}><LayoutDashboard/> Overview</button>
      <button className={"nav "+(activeNav==="patients"?"active":"")} aria-current={activeNav==="patients"?"page":undefined} onClick={()=>navigateTo("patients")}><Users/> Patients <span className="nav-count">{patients.length}</span></button>
      <button className={"nav "+(activeNav==="records"?"active":"")} aria-current={activeNav==="records"?"page":undefined} onClick={()=>navigateTo("records")}><FileText/> Medical records</button>
      <button className={"nav "+(activeNav==="assessment"?"active":"")} aria-current={activeNav==="assessment"?"page":undefined} onClick={()=>navigateTo("assessment")}><Activity/> Health assessment</button>
      <button className={"nav "+(activeNav==="assistant"?"active":"")} aria-current={activeNav==="assistant"?"page":undefined} onClick={()=>navigateTo("assistant")}><Bot/> Assistant</button>
      <button className={"nav "+(activeNav==="appointments"?"active":"")} aria-current={activeNav==="appointments"?"page":undefined} onClick={()=>navigateTo("appointments")}><CalendarDays/> Appointments</button>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><Stethoscope size={18}/></div><b>Private account</b><p>Records shown here belong to the signed-in Google account.</p></div><div className="profile"><div className="avatar">{accountEmail.slice(0,1).toUpperCase()||"G"}</div><div className="account-profile"><b>{accountEmail||"Google account"}</b><small>Signed in</small></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar" id="overview"><div><div className="eyebrow">PRIVATE CLINICAL DEMO / OVERVIEW</div><h1>Patient care overview</h1><p className="sub">Review records saved to this Google account.</p></div><div className="top-actions"><span className="signed-in-email">{accountEmail}</span><button className="primary small" onClick={signOut}><LogOut size={15}/> Sign out</button></div></header>
      {recordsError&&<p className="records-error" role="alert">{recordsError}</p>}
      <section className="stats">
        <div className="stat-card"><div className="stat-icon blue"><Users/></div><div><span>Total patients</span><strong>{patients.length.toString().padStart(2,"0")}</strong><small>Private account records</small></div></div>
        <div className="stat-card"><div className="stat-icon mint"><Activity/></div><div><span>Assessments</span><strong>{patients.filter(patient => patient.assessment).length.toString().padStart(2,"0")}</strong><small>Saved to MongoDB</small></div></div>
        <div className="stat-card"><div className="stat-icon amber"><Clock3/></div><div><span>Need review</span><strong>{result && result.level !== "green" ? "01" : "00"}</strong><small>Based on demo rules</small></div></div>
      </section>

      <div className="content-grid">
        <section className="panel patient-panel" id="patients">
          <div className="panel-head"><div><h2>Patients</h2><p>Select a private record to review</p></div><button className="primary small" onClick={()=>setShowForm(true)} disabled={assessmentSaving}><Plus size={16}/> Add patient</button></div>
          <div className="searchbox"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search patient name or ID"/></div>
          <div className="patient-list">{filtered.length ? filtered.map(p=><button key={p.id} disabled={assessmentSaving} className={"patient-row "+(active?.id===p.id?"selected":"")} onClick={()=>{setActive(p);setFiles([]);setForm(p.assessment?{...emptyAssessmentForm(),...p.assessment}:emptyAssessmentForm());setResult(p.assessment?assess(p.assessment):null);}}><div className="patient-avatar">{p.name.split(" ").map(x=>x[0]).join("").replace(".","").slice(0,2)}</div><div className="patient-info"><b>{p.name}</b><small>{p.code} · {p.age} yrs · {p.sex}</small></div><span className={"status "+(p.status==="Stable"?"stable":p.status==="Review"?"review":"follow")}>{p.status}</span><ChevronRight size={16} className="chev"/></button>) : <div className="empty-private-records">No saved patient records{query?" match this search":""}. Add a record to begin.</div>}</div>
          <div className="panel-foot">Showing {filtered.length} private records <span>Google account scoped</span></div>
        </section>

        <section className="panel profile-panel">
          {active ? <>
            <div className="panel-head"><div><h2>Patient profile</h2><p>Selected account-owned record</p></div><span className="record-tag">● Private record</span></div>
            <div className="profile-summary"><div className="big-avatar">{active.name.split(" ").map(x=>x[0]).join("").replace(".","").slice(0,2)}</div><div><h3>{active.name}</h3><p>{active.code}</p><div className="profile-meta"><span>{active.age} years</span><span>{active.sex}</span><span>Updated {new Date(active.last).toLocaleDateString()}</span></div></div></div>
            <div className="detail-grid"><div><small>Patient ID</small><b>{active.code}</b></div><div><small>Age</small><b>{active.age} years</b></div><div><small>Sex</small><b>{active.sex}</b></div><div><small>Record type</small><b>Private account record</b></div></div>
            <div className="section-divider"/>
            <div className="panel-head compact" id="records"><div><h3>Medical documents</h3><p>Files stay in this browser session only</p></div><label className="upload-btn"><UploadCloud size={16}/> Select files<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" onChange={handleFiles}/></label></div>
            <div className="file-list">{files.length===0?<div className="empty-files"><FileText size={22}/><span>No documents selected</span><small>Selected files are not uploaded or saved.</small></div>:files.map(f=><div className="file-row" key={f.id}><div className="file-icon"><FileText size={18}/></div><div className="file-info"><b>{f.name}</b><small>{f.size} · {f.type}</small></div><button className="remove" onClick={()=>setFiles(old=>old.filter(x=>x.id!==f.id))} aria-label="Remove file"><Trash2 size={16}/></button></div>)}</div>
            <p className="privacy-note"><AlertTriangle size={14}/> Do not select real medical documents. File contents are not uploaded to MongoDB.</p>
          </> : <div className="empty-profile"><Users size={24}/><h2>No patient selected</h2><p>Add a private record under this Google account to get started.</p></div>}
        </section>
      </div>

      <section className="panel assessment-panel" id="assessment">
        <div className="panel-head"><div><h2>Symptom & body condition assessment</h2><p>Record symptoms reported by the patient. This is not a diagnosis.</p></div><span className="demo-pill">RULE-BASED DEMO</span></div>
        <div className="assessment-layout">
          <fieldset className="assessment-fields" disabled={!active || assessmentSaving}>
          <div className="symptom-area">
            <h3>Current symptoms</h3><p className="hint">Select all symptoms the patient reports.</p>
            <div className="symptom-grid">
              {[["abdominal","Stomach / abdominal pain",Heart],["leg","Leg pain",Footprints],["headache","Headache",Brain],["sleep","Sleep difficulty",Moon],["fatigue","Fatigue / low energy",Activity],["irregular","Irregular periods",CalendarDays],["periodPain","Period-related pain",HeartPulse]].map(([key,label,Icon])=><label className={"symptom-option "+(form[key]?"checked":"")} key={key}><input type="checkbox" checked={form[key]} onChange={e=>update(key,e.target.checked)}/><Icon size={18}/><span>{label}</span><i/></label>)}
            </div>
            <div className="form-row"><label>Reported pain level <b>{form.pain}/10</b><input type="range" min="0" max="10" value={form.pain} onChange={e=>update("pain",Number(e.target.value))}/><div className="range-labels"><span>No pain</span><span>Severe pain</span></div></label><label>How long has it been present?<select value={form.duration} onChange={e=>update("duration",e.target.value)}><option value="today">Started today</option><option value="few">A few days</option><option value="more">More than a week</option></select></label></div>
            <div className="form-row"><label>Symptoms getting worse?<select value={form.worsening} onChange={e=>update("worsening",e.target.value)}><option value="no">No / not sure</option><option value="yes">Yes</option></select></label><label>Any severe or sudden symptoms?<select value={form.severe} onChange={e=>update("severe",e.target.value)}><option value="no">No</option><option value="yes">Yes</option></select></label></div>
            <div className="form-row"><label>Fainting or feeling about to faint?<select value={form.fainting} onChange={e=>update("fainting",e.target.value)}><option value="no">No</option><option value="yes">Yes</option></select></label><label>Difficulty breathing or chest pain?<select value={form.breathing} onChange={e=>update("breathing",e.target.value)}><option value="no">No</option><option value="yes">Yes</option></select></label></div>
            <label className="notes-label">Additional notes<textarea value={form.notes} onChange={e=>update("notes",e.target.value)} placeholder="When does the pain happen? Does it affect sleep or daily activities? (Avoid unnecessary identifying details.)"/></label>
            {!active&&<p className="assessment-disabled-note">Select or add a patient record before saving an assessment.</p>}
            <button className="primary assess-btn" onClick={saveAssessment}><Activity size={17}/>{assessmentSaving?"Saving…":"Save demo assessment"}</button>
          </div>
          </fieldset>
          <aside className="result-card">
            <div className="result-top"><span>ASSESSMENT RESULT</span><span className="spark">✦</span></div>
            <div className={"result-orb "+assessment.level}><div className="orb-inner"><HeartPulse size={30}/><strong>{result ? assessment.score+"/7" : "—"}</strong><small>urgency score</small></div></div>
            <div className={"result-label "+assessment.level}><i/> {assessment.label}</div>
            <p className="result-advice">{assessment.advice}</p>
            <div className="result-symptoms"><b>Reported symptoms</b>{assessment.symptoms.length ? assessment.symptoms.map(s=><span key={s}>• {s}</span>) : <small>Complete the symptom form to see selected symptoms.</small>}</div>
            <div className="result-disclaimer"><AlertTriangle size={15}/> This colour and score are illustrative only. They are not clinically validated and must not be used to diagnose, rule out, or stage any disease.</div>
          </aside>
        </div>
      </section>
      <section className="panel assistant-panel" id="assistant">
        <div className="panel-head"><div><h2>CareSphere assistant</h2><p>{isPagesBuild&&!hostedAssistantUrl?"The GitHub Pages build is waiting for its separately hosted RAG backend.":usesHostedAssistant?"Answers use the built-in educational notes through the hosted OpenAI service.":"Answers are retrieved from built-in educational notes using your local Ollama service."}</p></div><span className="demo-pill">{isPagesBuild&&!hostedAssistantUrl?"RAG SETUP":usesHostedAssistant?"HOSTED RAG":"LOCAL RAG"}</span></div>
        <div className="assistant-safety"><AlertTriangle size={15}/><span>Educational demo only. Don't enter or speak patient-identifying information. Uploaded files are not included. {usesHostedAssistant?"Public assistant questions are processed by OpenAI through Vercel.":"Browser speech may use its provider; a network failure falls back to local transcription."} This assistant cannot diagnose or recommend treatment.</span></div>
        <div className="assistant-messages" role="log" aria-live="polite" aria-label="Assistant conversation">
          {assistantMessages.map(message=><article className={"assistant-message "+message.role} key={message.id}>
            <div className="message-speaker">{message.role==="assistant"?"CareSphere assistant":"You"}</div>
            <p>{message.text}</p>
            {message.sources?.length>0&&<div className="message-sources"><b>Retrieved demo notes</b><ul>{message.sources.map(source=><li key={source.title}>{source.title}</li>)}</ul></div>}
          </article>)}
          {assistantLoading&&<div className="assistant-loading" role="status"><span className="loading-dot"/>Retrieving notes and generating a response…</div>}
        </div>
        {assistantError&&<p className="assistant-error" role="alert">{assistantError}</p>}
        <form className="assistant-form" onSubmit={askAssistant}>
          <label className="assistant-input-label" htmlFor="assistant-question">Your question</label>
          <div className="assistant-input-row">
            <textarea id="assistant-question" value={assistantQuestion} onChange={e=>setAssistantQuestion(e.target.value)} placeholder="Ask about the demo notes…" maxLength={1500} rows={2}/>
            <button type="button" className={"voice-button "+(listening?"listening":"")} onClick={toggleListening} aria-label={listening?"Stop voice input":"Speak your question"} title={offlineFallbackRef.current?"Stop and transcribe on this device":"Speak your question"} disabled={!canListen||assistantLoading||voiceStarting||voiceProcessing}><Mic size={17}/></button>
            <button type="submit" className="primary assistant-send" disabled={!assistantQuestion.trim()||assistantLoading||voiceProcessing}><Send size={16}/> Ask</button>
          </div>
          <div className="assistant-tools">
            <span aria-live="polite">{voiceNotice||(!canListen?"Voice input is not supported in this browser.":"Browser speech is preferred; a local model is used if its speech service is offline.")}</span>
            <button type="button" className="voice-reply-toggle" onClick={toggleVoiceReplies} aria-pressed={voiceReplies} title={canSpeak?"Toggle spoken responses":"Spoken responses not supported in this browser"}><>{voiceReplies?<Volume2 size={15}/>:<VolumeX size={15}/>} Voice replies {voiceReplies?"on":"off"}</></button>
          </div>
        </form>
      </section>
      <section className="panel appointments-panel" id="appointments">
        <div className="panel-head"><div><h2>Appointments</h2><p>Appointment scheduling is not available in this demo.</p></div></div>
        <div className="empty-files empty-appointments"><CalendarDays size={22}/><span>No appointments to show</span><small>Appointment scheduling is not available in this demo.</small></div>
      </section>
      <footer>CareSphere Clinical Demo <span>For educational demonstration only · Not for real patient care</span></footer>
    </main>

    {showForm && <div className="modal-backdrop" onClick={()=>setShowForm(false)}><form className="modal" onSubmit={addPatient} onClick={e=>e.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setShowForm(false)}><X/></button><div className="modal-icon"><Users/></div><h2>Add patient profile</h2><p>This record is stored remotely in MongoDB and linked to your Google account. Use fictional details only.</p><label>Patient name<input required maxLength={100} value={newPatient.name} onChange={e=>setNewPatient({...newPatient,name:e.target.value})} placeholder="e.g. Kavya R."/></label><div className="form-row"><label>Age<input required type="number" min="1" max="120" value={newPatient.age} onChange={e=>setNewPatient({...newPatient,age:e.target.value})} placeholder="Age"/></label><label>Sex<select value={newPatient.sex} onChange={e=>setNewPatient({...newPatient,sex:e.target.value})}><option>Female</option><option>Male</option><option>Other / prefer not to say</option></select></label></div><button className="primary full" type="submit">Create private record</button></form></div>}
  </div>;
}

createRoot(document.getElementById("root")).render(<App/>);
