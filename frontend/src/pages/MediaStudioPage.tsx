import { useState, useEffect, useRef } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiMusic, FiVideo, FiImage, FiPlay, FiPause, FiSkipForward, FiSkipBack,
  FiVolume2, FiVolumeX, FiRepeat, FiShuffle, FiPlus, FiTrash2, FiBookmark,
  FiRotateCw, FiCrop, FiSliders, FiDownload, FiCheck, FiX, FiMapPin,
  FiLayers, FiMaximize2, FiList, FiEdit3
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { mediaApi, filesApi } from '../services/api';
import { readFileBlob } from '../services/offlineOps';
import { FileItem, MediaPlaylist, VideoBookmark } from '../types';

export default function MediaStudioPage() {
  const [searchParams] = useSearchParams();
  const { fileId: routeFileId } = useParams<{ fileId?: string }>();
  const initialFileId = routeFileId || searchParams.get('fileId');
  const initialTab = searchParams.get('tab') as 'audio' | 'video' | 'image' | null;

  const [activeTab, setActiveTab] = useState<'audio' | 'video' | 'image'>(initialTab || 'audio');
  const [audioFiles, setAudioFiles] = useState<FileItem[]>([]);
  const [videoFiles, setVideoFiles] = useState<FileItem[]>([]);
  const [imageFiles, setImageFiles] = useState<FileItem[]>([]);
  const [playlists, setPlaylists] = useState<MediaPlaylist[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<MediaPlaylist | null>(null);
  const [loading, setLoading] = useState(true);

  // Audio State
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isLoop, setIsLoop] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Video State
  const [selectedVideo, setSelectedVideo] = useState<FileItem | null>(null);
  const [videoBookmarks, setVideoBookmarks] = useState<VideoBookmark[]>([]);
  const [newBookmarkLabel, setNewBookmarkLabel] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Image Editor State
  const [selectedImage, setSelectedImage] = useState<FileItem | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [sepia, setSepia] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [watermarkText, setWatermarkText] = useState('');
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const imageCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // New Playlist Modal
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');

  useEffect(() => {
    loadAllMedia();
  }, []);

  const loadAllMedia = async () => {
    setLoading(true);
    try {
      const [audios, videos, images, plists] = await Promise.all([
        mediaApi.getLibrary('audio').catch(() => []),
        mediaApi.getLibrary('video').catch(() => []),
        mediaApi.getLibrary('image').catch(() => []),
        mediaApi.getPlaylists().catch(() => []),
      ]);
      setAudioFiles(audios);
      setVideoFiles(videos);
      setImageFiles(images);
      setPlaylists(plists);

      if (initialFileId) {
        const audioIdx = audios.findIndex(a => a.id === initialFileId);
        if (audioIdx !== -1) {
          setActiveTab('audio');
          setCurrentTrackIndex(audioIdx);
          setIsPlaying(true);
        } else {
          const video = videos.find(v => v.id === initialFileId);
          if (video) {
            setActiveTab('video');
            setSelectedVideo(video);
          } else {
            const image = images.find(img => img.id === initialFileId);
            if (image) {
              setActiveTab('image');
              setSelectedImage(image);
            }
          }
        }
      } else {
        if (videos.length > 0) setSelectedVideo(videos[0]);
        if (images.length > 0) setSelectedImage(images[0]);
      }
    } catch {
      toast.error('Failed to load media library');
    }
    setLoading(false);
  };

  // Video Bookmarks
  useEffect(() => {
    if (selectedVideo) {
      mediaApi.getBookmarks(selectedVideo.id).then(setVideoBookmarks).catch(() => {});
    }
  }, [selectedVideo]);

  const addVideoBookmark = async () => {
    if (!selectedVideo || !videoRef.current) return;
    const time = videoRef.current.currentTime;
    try {
      const bm = await mediaApi.createBookmark(selectedVideo.id, {
        timestamp: time,
        label: newBookmarkLabel.trim() || `Bookmark at ${formatTime(time)}`,
      });
      setVideoBookmarks(prev => [...prev, bm]);
      setNewBookmarkLabel('');
      toast.success('Bookmark added');
    } catch {
      toast.error('Failed to add bookmark');
    }
  };

  const deleteVideoBookmark = async (id: string) => {
    try {
      await mediaApi.deleteBookmark(id);
      setVideoBookmarks(prev => prev.filter(b => b.id !== id));
      toast.success('Bookmark removed');
    } catch {
      toast.error('Failed to delete bookmark');
    }
  };

  // Audio Controls
  const currentAudio = audioFiles[currentTrackIndex];
  const [audioSrc, setAudioSrc] = useState('');
  const [videoSrc, setVideoSrc] = useState('');
  const [imageSrc, setImageSrc] = useState('');

  useEffect(() => {
    if (currentAudio) {
      // Use Service Worker 206 Partial Content Range Stream for 0ms seekable audio playback
      setAudioSrc(`/_opfs_stream/${encodeURIComponent(currentAudio.id)}`);
    } else {
      setAudioSrc('');
    }
  }, [currentAudio]);

  useEffect(() => {
    if (selectedVideo) {
      // Use Service Worker 206 Partial Content Range Stream for 0ms seekable video playback
      setVideoSrc(`/_opfs_stream/${encodeURIComponent(selectedVideo.id)}`);
    } else {
      setVideoSrc('');
    }
  }, [selectedVideo]);

  useEffect(() => {
    let url = '';
    if (selectedImage) {
      readFileBlob(selectedImage.id, selectedImage.mimeType || 'image/png')
        .then(blob => {
          url = URL.createObjectURL(blob);
          setImageSrc(url);
        })
        .catch(() => {
          setImageSrc(`/api/files/${selectedImage.id}/raw`);
        });
    } else {
      setImageSrc('');
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selectedImage]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  const playNext = () => {
    if (audioFiles.length === 0) return;
    if (isShuffle) {
      setCurrentTrackIndex(Math.floor(Math.random() * audioFiles.length));
    } else {
      setCurrentTrackIndex((currentTrackIndex + 1) % audioFiles.length);
    }
    setIsPlaying(true);
  };

  const playPrev = () => {
    if (audioFiles.length === 0) return;
    setCurrentTrackIndex((currentTrackIndex - 1 + audioFiles.length) % audioFiles.length);
    setIsPlaying(true);
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs)) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Playlist Create
  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    try {
      const pl = await mediaApi.createPlaylist(newPlaylistName.trim(), newPlaylistDesc.trim());
      setPlaylists(prev => [pl, ...prev]);
      setNewPlaylistName('');
      setNewPlaylistDesc('');
      setShowNewPlaylist(false);
      toast.success('Playlist created');
    } catch {
      toast.error('Failed to create playlist');
    }
  };

  // Render Image on Canvas with Filters & Watermark
  useEffect(() => {
    if (!selectedImage) return;
    const canvas = imageCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageSrc || `/api/files/${selectedImage.id}/raw`;
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;

      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Transformations
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) sepia(${sepia}%)`;
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();

      // Watermark Overlay
      if (watermarkText) {
        ctx.save();
        ctx.font = `bold ${Math.max(24, Math.round(canvas.width / 25))}px sans-serif`;
        ctx.fillStyle = 'rgba(0, 240, 255, 0.7)';
        ctx.textAlign = 'right';
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 8;
        ctx.fillText(watermarkText, canvas.width - 30, canvas.height - 30);
        ctx.restore();
      }
    };
  }, [selectedImage, brightness, contrast, saturation, sepia, rotation, flipH, flipV, watermarkText]);

  const downloadEditedImage = () => {
    const canvas = imageCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `edited_${selectedImage?.originalName || 'image.png'}`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    toast.success('Edited image downloaded');
  };

  const resetImageFilters = () => {
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setSepia(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setWatermarkText('');
  };

  return (
    <div className="max-w-7xl mx-auto w-full space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-white leading-tight flex items-center gap-2">
            Media
          </h1>
          <p className="text-sm text-fg-muted mt-1">Play audio and video, and edit images.</p>
        </div>

        <div className="flex items-center gap-2 p-1.5 glass rounded-2xl border border-white/10">
          <button
            onClick={() => setActiveTab('audio')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'audio' ? 'bg-cyan/20 text-cyan shadow-sm' : 'text-white/50 hover:text-white'
            }`}
          >
            <FiMusic size={16} /> Audio Studio
          </button>
          <button
            onClick={() => setActiveTab('video')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'video' ? 'bg-cyan/20 text-cyan shadow-sm' : 'text-white/50 hover:text-white'
            }`}
          >
            <FiVideo size={16} /> Video Theater
          </button>
          <button
            onClick={() => setActiveTab('image')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              activeTab === 'image' ? 'bg-cyan/20 text-cyan shadow-sm' : 'text-white/50 hover:text-white'
            }`}
          >
            <FiImage size={16} /> Image Editor
          </button>
        </div>
      </div>

      {/* AUDIO STUDIO */}
      {activeTab === 'audio' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Player Card */}
          <div className="lg:col-span-2 glass-strong rounded-3xl p-6 border border-cyan/20 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-64 h-64 bg-cyan/10 rounded-full blur-3xl pointer-events-none" />

            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-widest text-cyan px-2.5 py-1 rounded-full bg-cyan/10 border border-cyan/30">
                  Hi-Fi Audio
                </span>
                <span className="text-xs text-fg-subtle font-mono">
                  {audioFiles.length > 0 ? `${currentTrackIndex + 1} / ${audioFiles.length}` : '0 / 0'}
                </span>
              </div>

              <div className="text-center py-6">
                <div className="w-32 h-32 mx-auto rounded-3xl bg-gradient-to-tr from-cyan/30 via-blue-600/30 to-purple-600/30 border border-cyan/30 flex items-center justify-center shadow-lg shadow-cyan/10 mb-4 animate-pulse">
                  <FiMusic size={48} className="text-cyan" />
                </div>
                <h2 className="text-xl font-bold text-white truncate max-w-md mx-auto">
                  {currentAudio?.originalName || 'No track selected'}
                </h2>
                <p className="text-sm text-fg-subtle mt-1">
                  {currentAudio ? `${(currentAudio.size / 1048576).toFixed(2)} MB • ${currentAudio.mimeType}` : 'Select an audio file'}
                </p>
              </div>

              {/* Simulated Waveform / Audio Seek */}
              <div className="space-y-2">
                <div className="h-14 flex items-center justify-between gap-1 px-3 glass rounded-2xl border border-white/5 overflow-hidden">
                  {Array.from({ length: 48 }).map((_, i) => {
                    const progress = duration > 0 ? currentTime / duration : 0;
                    const isActive = i / 48 <= progress;
                    const height = Math.max(15, Math.sin(i * 0.4) * 40 + 35);
                    return (
                      <div
                        key={i}
                        className={`flex-1 rounded-full transition-all duration-150 ${
                          isActive ? 'bg-gradient-to-t from-cyan to-blue-400 shadow-sm shadow-cyan/50' : 'bg-white/10'
                        }`}
                        style={{ height: `${height}%` }}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-xs font-mono text-fg-subtle">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>

                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  value={currentTime}
                  onChange={e => {
                    if (audioRef.current) {
                      audioRef.current.currentTime = Number(e.target.value);
                      setCurrentTime(Number(e.target.value));
                    }
                  }}
                  className="w-full accent-cyan cursor-pointer"
                />
              </div>

              {/* Controls Bar */}
              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-3">
                  <button aria-label="Shuffle" title="Shuffle"
                    onClick={() => setIsShuffle(!isShuffle)}
                    className={`p-2.5 rounded-xl transition-all ${isShuffle ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
                  >
                    <FiShuffle size={18} />
                  </button>
                  <button aria-label="Repeat" title="Repeat"
                    onClick={() => setIsLoop(!isLoop)}
                    className={`p-2.5 rounded-xl transition-all ${isLoop ? 'bg-cyan/20 text-cyan' : 'text-fg-subtle hover:text-white'}`}
                  >
                    <FiRepeat size={18} />
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  <button aria-label="Previous track" title="Previous track" onClick={playPrev} className="p-3 rounded-2xl glass hover:bg-white/10 text-white/70 hover:text-white transition-colors">
                    <FiSkipBack size={20} />
                  </button>
                  <button
                    onClick={togglePlay}
                    className="p-4 rounded-3xl bg-gradient-to-r from-cyan to-blue-500 text-black font-bold shadow-lg shadow-cyan/30 hover:scale-105 transition-all"
                  >
                    {isPlaying ? <FiPause size={24} /> : <FiPlay size={24} className="translate-x-0.5" />}
                  </button>
                  <button aria-label="Next track" title="Next track" onClick={playNext} className="p-3 rounded-2xl glass hover:bg-white/10 text-white/70 hover:text-white transition-colors">
                    <FiSkipForward size={20} />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={() => setIsMuted(!isMuted)} className="text-fg-subtle hover:text-white">
                    {isMuted ? <FiVolumeX size={18} /> : <FiVolume2 size={18} />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={e => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      if (audioRef.current) audioRef.current.volume = v;
                      setIsMuted(false);
                    }}
                    className="w-20 accent-cyan cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <audio
              ref={audioRef}
              src={audioSrc}
              loop={isLoop}
              onError={() => {
                if (currentAudio && audioSrc.startsWith('/_opfs_stream/')) {
                  setAudioSrc(`/api/files/${currentAudio.id}/raw`);
                }
              }}
              onTimeUpdate={() => audioRef.current && setCurrentTime(audioRef.current.currentTime)}
              onLoadedMetadata={() => audioRef.current && setDuration(audioRef.current.duration)}
              onEnded={playNext}
              autoPlay={isPlaying}
            />
          </div>

          {/* Queue & Playlists Sidebar */}
          <div className="glass rounded-3xl p-5 border border-white/5 flex flex-col h-[520px]">
            <div className="flex items-center justify-between mb-4 border-b border-white/5 pb-3">
              <h3 className="font-semibold text-sm text-white/90 flex items-center gap-2">
                <FiList className="text-cyan" /> Audio Tracks ({audioFiles.length})
              </h3>
              <button
                onClick={() => setShowNewPlaylist(true)}
                className="text-xs px-2.5 py-1.5 rounded-xl glass hover:bg-cyan/20 text-cyan transition-colors flex items-center gap-1"
              >
                <FiPlus size={14} /> Playlist
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
              {audioFiles.map((file, idx) => {
                const isSelected = idx === currentTrackIndex;
                return (
                  <div
                    key={file.id}
                    onClick={() => {
                      setCurrentTrackIndex(idx);
                      setIsPlaying(true);
                    }}
                    className={`p-3 rounded-2xl cursor-pointer flex items-center justify-between transition-all ${
                      isSelected
                        ? 'bg-cyan/20 border border-cyan/40 text-cyan shadow-sm'
                        : 'glass-card hover:bg-white/5 text-white/70 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-mono text-fg-subtle w-4">{idx + 1}</span>
                      <div className="truncate">
                        <p className="text-xs font-medium truncate">{file.originalName}</p>
                        <p className="text-[11px] text-fg-subtle">{(file.size / 1048576).toFixed(1)} MB</p>
                      </div>
                    </div>
                    {isSelected && isPlaying && (
                      <span className="flex gap-0.5 items-end h-3">
                        <span className="w-1 bg-cyan rounded-full animate-bounce" style={{ height: '100%' }} />
                        <span className="w-1 bg-cyan rounded-full animate-bounce delay-75" style={{ height: '60%' }} />
                        <span className="w-1 bg-cyan rounded-full animate-bounce delay-150" style={{ height: '80%' }} />
                      </span>
                    )}
                  </div>
                );
              })}
              {audioFiles.length === 0 && (
                <div className="text-center py-12 text-fg-subtle text-xs">
                  No audio files in drive. Upload MP3/WAV/FLAC to start playing.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIDEO THEATER */}
      {activeTab === 'video' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-strong rounded-3xl p-5 border border-purple-500/20 space-y-4">
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-white/10">
              {selectedVideo ? (
                <video
                  ref={videoRef}
                  src={videoSrc}
                  controls
                  onError={() => {
                    if (selectedVideo && videoSrc.startsWith('/_opfs_stream/')) {
                      setVideoSrc(`/api/files/${selectedVideo.id}/raw`);
                    }
                  }}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center text-fg-subtle">
                  <FiVideo size={48} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Select a video file to watch</p>
                </div>
              )}
            </div>

            {/* Video Controls & Speeds */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-fg-subtle">Speed:</span>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map(speed => (
                  <button
                    key={speed}
                    onClick={() => {
                      setPlaybackSpeed(speed);
                      if (videoRef.current) videoRef.current.playbackRate = speed;
                    }}
                    className={`px-2 py-1 rounded-lg text-xs font-mono transition-colors ${
                      playbackSpeed === speed ? 'bg-purple-500/30 text-purple-300 border border-purple-500/40' : 'glass text-fg-subtle hover:text-white'
                    }`}
                  >
                    {speed}x
                  </button>
                ))}
              </div>

              {/* Add Bookmark form */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Bookmark note..."
                  value={newBookmarkLabel}
                  onChange={e => setNewBookmarkLabel(e.target.value)}
                  className="px-3 py-1.5 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-purple-400 w-44"
                />
                <button
                  onClick={addVideoBookmark}
                  disabled={!selectedVideo}
                  className="px-3 py-1.5 rounded-xl bg-purple-500/30 border border-purple-500/40 text-purple-300 text-xs hover:bg-purple-500/40 transition-colors flex items-center gap-1"
                >
                  <FiBookmark size={14} /> Add Marker
                </button>
              </div>
            </div>
          </div>

          {/* Video List & Timestamp Bookmarks */}
          <div className="glass rounded-3xl p-5 border border-white/5 flex flex-col h-[520px]">
            <h3 className="font-semibold text-sm text-white/90 mb-3 flex items-center gap-2">
              <FiVideo className="text-purple-400" /> Video Library ({videoFiles.length})
            </h3>
            <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar mb-4 pb-2 border-b border-white/5">
              {videoFiles.map(v => (
                <div
                  key={v.id}
                  onClick={() => setSelectedVideo(v)}
                  className={`p-2.5 rounded-xl cursor-pointer flex items-center justify-between text-xs transition-all ${
                    selectedVideo?.id === v.id ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' : 'glass-card text-white/60 hover:text-white'
                  }`}
                >
                  <span className="truncate">{v.originalName}</span>
                  <span className="text-[11px] text-fg-subtle">{(v.size / 1048576).toFixed(1)} MB</span>
                </div>
              ))}
            </div>

            <h3 className="font-semibold text-sm text-white/90 mb-2 flex items-center gap-2">
              <FiBookmark className="text-cyan" /> Timestamp Markers ({videoBookmarks.length})
            </h3>
            <div className="flex-1 overflow-y-auto space-y-1.5 custom-scrollbar">
              {videoBookmarks.map(b => (
                <div
                  key={b.id}
                  className="p-2.5 rounded-xl glass-card border border-white/5 flex items-center justify-between text-xs group"
                >
                  <div
                    onClick={() => {
                      if (videoRef.current) {
                        videoRef.current.currentTime = b.timestamp;
                        videoRef.current.play();
                      }
                    }}
                    className="cursor-pointer flex-1 min-w-0"
                  >
                    <span className="font-mono text-cyan mr-2 font-semibold">[{formatTime(b.timestamp)}]</span>
                    <span className="text-white/80 truncate">{b.label}</span>
                  </div>
                  <button aria-label="Delete" title="Delete"
                    onClick={() => deleteVideoBookmark(b.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-red-400 hover:text-red-300 transition-opacity"
                  >
                    <FiTrash2 size={13} />
                  </button>
                </div>
              ))}
              {videoBookmarks.length === 0 && (
                <div className="text-center py-6 text-fg-subtle text-xs">
                  No timestamp markers saved yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* IMAGE EDITOR */}
      {activeTab === 'image' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Canvas Preview Area */}
          <div className="lg:col-span-2 glass-strong rounded-3xl p-5 border border-pink-500/20 flex flex-col items-center justify-center min-h-[500px] overflow-hidden relative">
            <canvas
              ref={imageCanvasRef}
              className="max-w-full max-h-[480px] object-contain rounded-2xl shadow-2xl border border-white/10"
            />
            {imageFiles.length === 0 && (
              <div className="text-center text-fg-subtle">
                <FiImage size={48} className="mx-auto mb-2 opacity-30" />
                <p className="text-sm">No image files available in drive.</p>
              </div>
            )}
          </div>

          {/* Adjustments & Filters Control Panel */}
          <div className="glass rounded-3xl p-5 border border-white/5 space-y-4 h-[540px] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="font-semibold text-sm text-white/90 flex items-center gap-2">
                <FiSliders className="text-pink-400" /> Image Adjustments
              </h3>
              <button
                onClick={resetImageFilters}
                className="text-xs px-2.5 py-1 rounded-lg glass text-fg-subtle hover:text-white transition-colors"
              >
                Reset
              </button>
            </div>

            {/* Select Image */}
            <div className="space-y-1">
              <label className="text-xs text-fg-subtle">Select Image:</label>
              <select
                value={selectedImage?.id || ''}
                onChange={e => {
                  const img = imageFiles.find(f => f.id === e.target.value);
                  if (img) setSelectedImage(img);
                }}
                className="w-full p-2 rounded-xl glass border border-white/10 text-xs text-white bg-transparent"
              >
                {imageFiles.map(img => (
                  <option key={img.id} value={img.id} className="bg-slate-900 text-white">
                    {img.originalName}
                  </option>
                ))}
              </select>
            </div>

            {/* Sliders */}
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs text-white/60 mb-1">
                  <span>Brightness</span>
                  <span>{brightness}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  value={brightness}
                  onChange={e => setBrightness(Number(e.target.value))}
                  className="w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-white/60 mb-1">
                  <span>Contrast</span>
                  <span>{contrast}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  value={contrast}
                  onChange={e => setContrast(Number(e.target.value))}
                  className="w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-white/60 mb-1">
                  <span>Saturation</span>
                  <span>{saturation}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  value={saturation}
                  onChange={e => setSaturation(Number(e.target.value))}
                  className="w-full accent-pink-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-white/60 mb-1">
                  <span>Sepia Filter</span>
                  <span>{sepia}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={sepia}
                  onChange={e => setSepia(Number(e.target.value))}
                  className="w-full accent-pink-500 cursor-pointer"
                />
              </div>
            </div>

            {/* Transformations */}
            <div className="space-y-2 pt-2 border-t border-white/5">
              <label className="text-xs text-fg-subtle">Transform:</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setRotation(r => (r + 90) % 360)}
                  className="p-2 rounded-xl glass hover:bg-white/10 text-xs text-white flex items-center justify-center gap-1"
                >
                  <FiRotateCw size={14} /> +90°
                </button>
                <button
                  onClick={() => setFlipH(!flipH)}
                  className={`p-2 rounded-xl glass text-xs flex items-center justify-center gap-1 ${flipH ? 'bg-pink-500/20 text-pink-400' : 'text-white'}`}
                >
                  Flip H
                </button>
                <button
                  onClick={() => setFlipV(!flipV)}
                  className={`p-2 rounded-xl glass text-xs flex items-center justify-center gap-1 ${flipV ? 'bg-pink-500/20 text-pink-400' : 'text-white'}`}
                >
                  Flip V
                </button>
              </div>
            </div>

            {/* Watermark Overlay */}
            <div className="space-y-1 pt-2 border-t border-white/5">
              <label className="text-xs text-fg-subtle">Watermark Text:</label>
              <input
                type="text"
                placeholder="e.g. © NexusCloud 2026"
                value={watermarkText}
                onChange={e => setWatermarkText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-pink-500"
              />
            </div>

            {/* Download Button */}
            <button
              onClick={downloadEditedImage}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-medium text-xs shadow-lg shadow-pink-500/20 hover:scale-[1.02] transition-all flex items-center justify-center gap-2"
            >
              <FiDownload size={14} /> Download Processed Image
            </button>
          </div>
        </div>
      )}

      {/* New Playlist Modal */}
      {showNewPlaylist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-full max-w-md glass-strong rounded-3xl p-6 border border-cyan/30 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Create Media Playlist</h3>
              <button aria-label="Close" title="Close" onClick={() => setShowNewPlaylist(false)} className="text-fg-subtle hover:text-white">
                <FiX size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Playlist name..."
                value={newPlaylistName}
                onChange={e => setNewPlaylistName(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-cyan"
              />
              <textarea
                placeholder="Description (optional)..."
                value={newPlaylistDesc}
                onChange={e => setNewPlaylistDesc(e.target.value)}
                className="w-full p-3 rounded-2xl glass border border-white/10 text-sm text-white focus:outline-none focus:border-cyan h-24"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowNewPlaylist(false)}
                className="px-4 py-2 rounded-xl glass text-xs text-white/60 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreatePlaylist}
                className="px-4 py-2 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-xs shadow-md transition-all"
              >
                Create
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
