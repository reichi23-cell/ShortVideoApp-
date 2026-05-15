import React, { useState, useRef, useEffect, useMemo } from 'react';
import { StatusBar, StyleSheet, View, Text, TouchableOpacity, TouchableWithoutFeedback, Dimensions, PanResponder, Animated, ScrollView, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Video, { VideoRef } from 'react-native-video';
import ProEditor from './ProEditor';
import { Play, Pause, Scissors, Wand2, SlidersHorizontal, ImagePlus, X, LayoutGrid, Film, Plus, SkipBack } from 'lucide-react-native';
import { launchImageLibrary } from 'react-native-image-picker';

const { width } = Dimensions.get('window');

interface AssetItem {
  id: string;
  uri: string;
  fileName?: string;
  duration?: number;
  startTime?: number;
  sourceTrimStart?: number;
  sourceDuration?: number;
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentVideoUri, setCurrentVideoUri] = useState<string | null>(null);
  const [videoAssets, setVideoAssets] = useState<AssetItem[]>([]);
  const [timelineClips, setTimelineClips] = useState<AssetItem[]>([]);
  const [audioClipsA1, setAudioClipsA1] = useState<AssetItem[]>([]);
  const [clipHistory, setClipHistory] = useState<AssetItem[][]>([]);
  
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isLandscape = screenWidth > screenHeight;
  
  // Timeline State
  const [timelineTime, setTimelineTime] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [pendingSeek, setPendingSeek] = useState<number | null>(null);
  
  // Trim Edit State
  const [isTrimMode, setIsTrimMode] = useState(false);
  const [trimClip, setTrimClip] = useState<AssetItem | null>(null);
  const trimSliderWidth = width - 48; // Screen width minus padding
  const [trimLeft, setTrimLeft] = useState(0);
  const [trimRight, setTrimRight] = useState(trimSliderWidth);

  // Play/Pause Tap State
  const [showPlayPauseIcon, setShowPlayPauseIcon] = useState<'play' | 'pause' | null>(null);
  const playPauseAnim = useRef(new Animated.Value(0)).current;

  const videoRef = useRef<VideoRef>(null);
  const trimVideoRef = useRef<VideoRef>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const drawerAnim = useRef(new Animated.Value(-width)).current;
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);

  const timelinePadding = 24;
  const timelineWidth = width - 104; // 24 (left) + 12 (margin) + 44 (button) + 24 (right) = 104

  // Calculate global start times and total duration
  const clipsWithTime = useMemo(() => {
    let currentStart = 0;
    return timelineClips.map((clip, index) => {
      // Default to true. First clip never has a transition into it.
      const hasTransition = clip.hasTransition !== false && index > 0;
      // Use custom duration if set, otherwise 0.5s default
      const overlap = hasTransition ? (clip.transitionDuration !== undefined ? clip.transitionDuration : 0.5) : 0;
      
      // Pull start time back by the overlap amount
      currentStart = Math.max(0, currentStart - overlap);
      
      const c = { ...clip, startTime: currentStart, hasTransition };
      currentStart += (clip.duration || 5); // Default to 5s if loading
      return c;
    });
  }, [timelineClips]);

  // Total duration is the end of the last clip, which is exactly currentStart after mapping
  const totalTimelineDuration = clipsWithTime.length > 0 
    ? clipsWithTime[clipsWithTime.length - 1].startTime! + (clipsWithTime[clipsWithTime.length - 1].duration || 5)
    : 0;
  const playingClip = clipsWithTime.find(c => c.uri === currentVideoUri);

  // --- FIX FOR PANRESPONDER CLOSURE STALE STATE ---
  const stateRef = useRef({ totalTimelineDuration, clipsWithTime, currentVideoUri });
  useEffect(() => {
    stateRef.current = { totalTimelineDuration, clipsWithTime, currentVideoUri };
  }, [totalTimelineDuration, clipsWithTime, currentVideoUri]);
  // -------------------------------------------------

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: isScrubbing ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [isScrubbing, fadeAnim]);

  // Reset Trim handles when opening Trim mode
  useEffect(() => {
    if (isTrimMode && trimClip) {
      const sourceDur = trimClip.sourceDuration || trimClip.duration || 5;
      const startPct = (trimClip.sourceTrimStart || 0) / sourceDur;
      const endPct = ((trimClip.sourceTrimStart || 0) + (trimClip.duration || sourceDur)) / sourceDur;
      setTrimLeft(startPct * trimSliderWidth);
      setTrimRight(endPct * trimSliderWidth);
    } else if (isTrimMode) {
      setTrimLeft(0);
      setTrimRight(trimSliderWidth);
    }
  }, [isTrimMode, trimClip, trimSliderWidth]);

  const togglePlayPause = () => {
    if (!currentVideoUri) return;
    const nextState = !isPlaying;
    setIsPlaying(nextState);
    
    setShowPlayPauseIcon(nextState ? 'play' : 'pause');
    playPauseAnim.setValue(1);
    Animated.timing(playPauseAnim, {
      toValue: 0,
      duration: 600,
      useNativeDriver: true,
    }).start(() => setShowPlayPauseIcon(null));
  };

  const handlePickVideo = async () => {
    const result = await launchImageLibrary({ mediaType: 'video', selectionLimit: 0 });
    
    if (result.assets && result.assets.length > 0) {
      const newAssets = result.assets
        .filter(a => a.uri)
        .map((a, index) => ({
          uri: a.uri!,
          id: a.fileName || `${Date.now()}-${index}`,
          fileName: a.fileName
        }));

      setVideoAssets(prev => [...prev, ...newAssets]);
      openDrawer();
    }
  };

  const selectAsset = (item: AssetItem) => {
    if (!timelineClips.find(c => c.id === item.id)) {
      setTimelineClips(prev => [...prev, item]);
    }
    
    const clipIndex = timelineClips.findIndex(c => c.id === item.id);
    if (clipIndex !== -1) {
      const targetClip = clipsWithTime[clipIndex];
      setCurrentVideoUri(targetClip.uri);
      setTimelineTime(targetClip.startTime || 0);
      setPendingSeek(targetClip.sourceTrimStart || 0);
      setIsPlaying(true);
    } else {
      setCurrentVideoUri(item.uri);
      setTimelineTime(totalTimelineDuration);
      setPendingSeek(0);
      setIsPlaying(true);
    }
    closeDrawer();
  };

  const openDrawer = () => {
    Animated.spring(drawerAnim, {
      toValue: 0,
      useNativeDriver: true,
      bounciness: 5,
    }).start();
  };

  const closeDrawer = () => {
    Animated.spring(drawerAnim, {
      toValue: -width,
      useNativeDriver: true,
      bounciness: 0,
    }).start();
  };

  const handleThumbnailLoad = (id: string, duration: number) => {
    setTimelineClips(prev => prev.map(c => {
      if (c.id === id && c.sourceDuration === undefined) {
        return { ...c, sourceDuration: duration, duration, sourceTrimStart: 0 };
      }
      return c;
    }));
  };

  const handleScrub = (x: number) => {
    const { totalTimelineDuration: totalDur, clipsWithTime: clips, currentVideoUri: currUri } = stateRef.current;
    if (totalDur === 0) return;
    
    const boundedX = Math.max(0, Math.min(x, timelineWidth));
    const percentage = boundedX / timelineWidth;
    const targetGlobalTime = percentage * totalDur;
    
    setTimelineTime(targetGlobalTime);
    
    const targetClip = clips.find(c => targetGlobalTime >= c.startTime! && targetGlobalTime < c.startTime! + (c.duration || 5)) || clips[clips.length - 1];
    
    if (targetClip) {
      const localTime = targetGlobalTime - targetClip.startTime!;
      const actualVideoTime = localTime + (targetClip.sourceTrimStart || 0);
      if (currUri !== targetClip.uri) {
        setCurrentVideoUri(targetClip.uri);
        setPendingSeek(actualVideoTime);
      } else {
        videoRef.current?.seek(actualVideoTime);
      }
    }
  };

  const moveToNextClip = () => {
    const { clipsWithTime: clips, currentVideoUri: currUri } = stateRef.current;
    const currentPlaying = clips.find(c => c.uri === currUri);
    if (currentPlaying) {
      const currentIndex = clips.findIndex(c => c.id === currentPlaying.id);
      if (currentIndex < clips.length - 1) {
        const nextClip = clips[currentIndex + 1];
        setCurrentVideoUri(nextClip.uri);
        setTimelineTime(nextClip.startTime!);
        setPendingSeek(nextClip.sourceTrimStart || 0);
      } else {
        setIsPlaying(false);
        setTimelineTime(0);
        setCurrentVideoUri(clips[0].uri);
        setPendingSeek(clips[0].sourceTrimStart || 0);
      }
    }
  };

  const applyTrim = () => {
    if (trimClip) {
      const sourceDur = trimClip.sourceDuration || trimClip.duration || 5;
      const newSourceTrimStart = (trimLeft / trimSliderWidth) * sourceDur;
      const newDuration = ((trimRight - trimLeft) / trimSliderWidth) * sourceDur;
      
      setTimelineClips(prev => prev.map(c => 
        c.id === trimClip.id 
          ? { ...c, sourceTrimStart: newSourceTrimStart, duration: newDuration, sourceDuration: sourceDur }
          : c
      ));
    }
    setIsTrimMode(false);
  };

  const undoAction = () => {
    setClipHistory(prev => {
      if (prev.length === 0) return prev;
      const newHistory = [...prev];
      const lastState = newHistory.pop();
      setTimelineClips(lastState as AssetItem[]);
      return newHistory;
    });
  };

  const splitClip = (clipId: string) => {
    const { clipsWithTime } = stateRef.current;
    const clipIndex = clipsWithTime.findIndex(c => c.id === clipId);
    if (clipIndex === -1) return;
    
    const clip = clipsWithTime[clipIndex];
    if (timelineTime > clip.startTime! && timelineTime < clip.startTime! + (clip.duration || 5)) {
      const splitPointLocal = timelineTime - clip.startTime!;
      
      const clipA = {
        ...clip,
        duration: splitPointLocal
      };
      
      const clipB = {
        ...clip,
        id: Math.random().toString(36).substring(7),
        sourceTrimStart: (clip.sourceTrimStart || 0) + splitPointLocal,
        duration: (clip.duration || 5) - splitPointLocal
      };
      
      setTimelineClips(prev => {
        setClipHistory(h => [...h, prev]); // Save history
        const newClips = [...prev];
        const actualIndex = prev.findIndex(c => c.id === clipId);
        newClips.splice(actualIndex, 1, clipA, clipB);
        return newClips;
      });
    }
  };

  const deleteClip = (clipId: string) => {
    setTimelineClips(prev => {
      setClipHistory(h => [...h, prev]); // Save history
      return prev.filter(c => c.id !== clipId);
    });
  };

  const toggleTransitions = (clipIds: string[]) => {
    setTimelineClips(prev => {
      setClipHistory(h => [...h, prev]); // Save history
      return prev.map(c => 
        clipIds.includes(c.id) ? { ...c, hasTransition: c.hasTransition === false ? true : false } : c
      );
    });
  };

  const updateTransitionDuration = (clipId: string, duration: number) => {
    setTimelineClips(prev => {
      setClipHistory(h => [...h, prev]); // Save history
      return prev.map(c => c.id === clipId ? { ...c, transitionDuration: duration, hasTransition: true } : c);
    });
  };

  const detachAudio = (clipId: string) => {
    const { clipsWithTime } = stateRef.current;
    const clip = clipsWithTime.find(c => c.id === clipId);
    if (!clip) return;

    // Add to A1 Track
    setAudioClipsA1(prev => [...prev, { ...clip, id: Math.random().toString(36).substring(7) }]);
    
    // Mute original V1 clip
    setTimelineClips(prev => {
      setClipHistory(h => [...h, prev]);
      return prev.map(c => c.id === clipId ? { ...c, isMuted: true } : c);
    });
  };

  const seekToTime = (time: number) => {
    const validTime = Math.max(0, Math.min(time, totalTimelineDuration));
    setTimelineTime(validTime);
    
    const { clipsWithTime } = stateRef.current;
    const clip = clipsWithTime.find(c => validTime >= c.startTime! && validTime < c.startTime! + (c.duration || 5));
    
    if (clip) {
      if (clip.uri !== currentVideoUri) {
        setCurrentVideoUri(clip.uri);
        setPendingSeek(validTime - clip.startTime!);
      } else {
        videoRef.current?.seek(validTime - clip.startTime!);
      }
    }
  };

  const handleVideoProgress = (data: any) => {
    if (!isScrubbing && playingClip && !isTrimMode) {
      const currentLocalTime = data.currentTime - (playingClip.sourceTrimStart || 0);
      if (currentLocalTime >= (playingClip.duration || playingClip.sourceDuration || 5)) {
        moveToNextClip();
      } else if (currentLocalTime >= 0) {
        setTimelineTime(playingClip.startTime! + currentLocalTime);
      }
    }
  };

  const handleVideoEnd = () => {
    if (playingClip && !isTrimMode) {
      moveToNextClip();
    }
  };

  const videoPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return Math.abs(gestureState.dx) > 20 && Math.abs(gestureState.dy) < 30;
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dx > 50) openDrawer();
        else if (gestureState.dx < -50) closeDrawer();
      },
    })
  ).current;

  const timelinePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt, gestureState) => {
        setIsScrubbing(true);
        setIsPlaying(false);
        const x = gestureState.x0 - timelinePadding;
        handleScrub(x);

        longPressTimer.current = setTimeout(() => {
          const { totalTimelineDuration: totalDur, clipsWithTime: clips } = stateRef.current;
          const boundedX = Math.max(0, Math.min(x, timelineWidth));
          const percentage = boundedX / timelineWidth;
          const targetGlobalTime = percentage * totalDur;
          const targetClip = clips.find(c => targetGlobalTime >= c.startTime! && targetGlobalTime < c.startTime! + (c.duration || 5));
          if (targetClip) {
            setTrimClip(targetClip);
            setIsTrimMode(true);
            setIsScrubbing(false);
          }
        }, 600);
      },
      onPanResponderMove: (evt, gestureState) => {
        if (Math.abs(gestureState.dx) > 10 || Math.abs(gestureState.dy) > 10) {
          if (longPressTimer.current) clearTimeout(longPressTimer.current);
        }
        if (!isTrimMode) {
          handleScrub(gestureState.moveX - timelinePadding);
        }
      },
      onPanResponderRelease: () => {
        if (longPressTimer.current) clearTimeout(longPressTimer.current);
        if (!isTrimMode) setIsScrubbing(false);
      },
    })
  ).current;

  // Trim Slider Drag Responders
  const trimLeftRef = useRef(0);
  const trimRightRef = useRef(0);

  const leftTrimResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { trimLeftRef.current = trimLeft; },
      onPanResponderMove: (evt, gestureState) => {
        const newLeft = Math.max(0, Math.min(trimLeftRef.current + gestureState.dx, trimRight - 30));
        setTrimLeft(newLeft);
        if (trimClip?.sourceDuration) {
          trimVideoRef.current?.seek((newLeft / trimSliderWidth) * trimClip.sourceDuration);
        }
      },
    })
  ).current;

  const rightTrimResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { trimRightRef.current = trimRight; },
      onPanResponderMove: (evt, gestureState) => {
        const newRight = Math.max(trimLeft + 30, Math.min(trimRightRef.current + gestureState.dx, trimSliderWidth));
        setTrimRight(newRight);
        if (trimClip?.sourceDuration) {
          trimVideoRef.current?.seek((newRight / trimSliderWidth) * trimClip.sourceDuration);
        }
      },
    })
  ).current;

  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return "00:00.00";
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  const progressWidth = totalTimelineDuration > 0 ? (timelineTime / totalTimelineDuration) * 100 : 0;

  if (isLandscape) {
    return (
      <ProEditor
        currentVideoUri={currentVideoUri}
        isPlaying={isPlaying}
        togglePlayPause={togglePlayPause}
        timelineTime={timelineTime}
        videoAssets={videoAssets}
        handlePickVideo={handlePickVideo}
        selectAsset={selectAsset}
        timelineClips={clipsWithTime} // Pass clipsWithTime to ProEditor to ensure we have startTime
        totalTimelineDuration={totalTimelineDuration}
        splitClip={splitClip}
        deleteClip={deleteClip}
        undoAction={undoAction}
        toggleTransitions={toggleTransitions}
        updateTransitionDuration={updateTransitionDuration}
        audioClipsA1={audioClipsA1}
        detachAudio={detachAudio}
        onVideoProgress={handleVideoProgress}
        onVideoEnd={handleVideoEnd}
        seekToTime={seekToTime}
      />
    );
  }

  return (
    <View style={styles.container}>
      {/* Video Background with Gesture */}
      <View style={StyleSheet.absoluteFill} {...videoPanResponder.panHandlers}>
        {currentVideoUri ? (
          <>
            <Video
              ref={videoRef}
              source={{ uri: currentVideoUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              paused={!isPlaying || isScrubbing || isTrimMode}
              onLoad={(data) => {
                if (pendingSeek !== null) {
                  videoRef.current?.seek(pendingSeek);
                  setPendingSeek(null);
                }
              }}
              onProgress={handleVideoProgress}
              onEnd={handleVideoEnd}
            />
            {/* Invisible Play/Pause Toggle Area */}
            <TouchableWithoutFeedback onPress={togglePlayPause}>
               <View style={styles.playPauseHitArea}>
                  {showPlayPauseIcon && (
                    <Animated.View style={[
                      styles.centerIconContainer, 
                      { 
                        opacity: playPauseAnim, 
                        transform: [{ scale: playPauseAnim.interpolate({ inputRange: [0, 1], outputRange: [1.5, 1] }) }] 
                      }
                    ]}>
                       {showPlayPauseIcon === 'play' ? (
                         <Play color="#FFF" size={48} fill="#FFF" style={{ marginLeft: 6 }} />
                       ) : (
                         <Pause color="#FFF" size={48} fill="#FFF" />
                       )}
                    </Animated.View>
                  )}
               </View>
            </TouchableWithoutFeedback>
          </>
        ) : (
          <View style={styles.emptyVideoPlaceholder}>
            <Text style={styles.placeholderText}>Tap + to add AI Video</Text>
            <Text style={styles.helperText}>Swipe right to open Assets ➔</Text>
          </View>
        )}
      </View>

      {/* Dynamic Scrub Overlay */}
      {currentVideoUri && (
        <Animated.View style={[styles.scrubOverlay, { opacity: fadeAnim }]} pointerEvents="none">
          <View style={styles.timecodeGlass}>
            <Text style={styles.timecodeText}>{formatTime(timelineTime)}</Text>
          </View>
        </Animated.View>
      )}

      {/* Assets Drawer */}
      <Animated.View 
        style={[styles.assetsDrawer, { transform: [{ translateX: drawerAnim }] }]}
        {...videoPanResponder.panHandlers}
      >
        <View style={[styles.drawerHeader, { paddingTop: Math.max(insets.top, 20) }]}>
          <View style={styles.drawerTitleContainer}>
            <LayoutGrid color="#FFF" size={24} />
            <Text style={styles.drawerTitle}>Assets</Text>
          </View>
          <TouchableOpacity onPress={closeDrawer} style={styles.closeButton}>
            <X color="#FFF" size={24} />
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.assetGrid}>
            <TouchableOpacity style={styles.assetItem} onPress={handlePickVideo}>
              <ImagePlus color="#666" size={32} />
              <Text style={styles.assetText}>Add Multi</Text>
            </TouchableOpacity>
            
            {videoAssets.map((item, index) => {
              const isSelected = playingClip?.uri === item.uri;
              return (
                <TouchableOpacity 
                  key={item.id + index} 
                  style={[styles.mockAssetItem, isSelected && styles.selectedAssetItem]}
                  onPress={() => selectAsset(item)}
                >
                  <Video
                    source={{ uri: item.uri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                    paused={true}
                    muted={true}
                  />
                  {isSelected && <View style={styles.selectedOverlay} />}
                  <View style={styles.thumbnailLabel}>
                    <Text style={styles.thumbnailLabelText} numberOfLines={1}>
                      Clip {index + 1}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>

      {/* Top Gradient/Overlay Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 20) }]} pointerEvents="box-none">
        <TouchableOpacity style={styles.headerTitleContainer} onPress={openDrawer}>
          <LayoutGrid color="#FFF" size={20} />
          <Text style={styles.headerTitle}>Assets ({videoAssets.length})</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.iconButton} onPress={handlePickVideo}>
          <ImagePlus color="#FFF" size={24} />
        </TouchableOpacity>
      </View>

      {/* Bottom Controls */}
      <View style={[styles.bottomControls, { paddingBottom: Math.max(insets.bottom, 20) }]} pointerEvents="box-none">
        
        {/* Fit-to-screen Timeline Area */}
        <View style={styles.timelineRow}>
          {/* Rewind Button */}
          <TouchableOpacity style={styles.sideRewindButton} onPress={() => seekToTime(0)}>
            <SkipBack color="#FFF" size={20} />
          </TouchableOpacity>

          <View style={styles.timelineWrapper} {...timelinePanResponder.panHandlers}>
            {timelineClips.length === 0 ? (
              <TouchableOpacity style={styles.emptyTimeline} onPress={openDrawer}>
                <Plus color="#888" size={24} style={{ marginBottom: 4 }} />
                <Text style={styles.emptyTimelineText}>Tap to add assets</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.timelineTrackLayout} pointerEvents="none">
                {clipsWithTime.map((clip, idx) => {
                  const clipWidthPct = ((clip.duration || 5) / totalTimelineDuration) * 100;
                  const isClipActive = playingClip?.id === clip.id;
                  return (
                    <View key={clip.id + idx} style={[styles.timelineClipTrack, { width: `${clipWidthPct}%` }, isClipActive && styles.timelineClipActive]}>
                      <Video 
                        source={{ uri: clip.uri }} 
                        style={StyleSheet.absoluteFill} 
                        paused muted resizeMode="cover" 
                        onLoad={(d) => handleThumbnailLoad(clip.id, d.duration)}
                      />
                      <View style={styles.timelineClipOverlay} />
                    </View>
                  )
                })}
              </View>
            )}
            
            {/* Playhead */}
            {timelineClips.length > 0 && (
              <View style={[styles.playhead, { left: `${progressWidth}%` }]} pointerEvents="none" />
            )}
          </View>

          {/* Add Button */}
          <TouchableOpacity style={styles.sideAddButton} onPress={openDrawer}>
            <Plus color="#FFF" size={24} />
          </TouchableOpacity>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.actionButton}>
            <SlidersHorizontal color="#FFF" size={24} />
            <Text style={styles.actionText}>Grade</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.playButton} 
            onPress={() => setIsPlaying(!isPlaying)}
            disabled={!currentVideoUri}
          >
            {isPlaying ? (
              <Pause color="#000" size={32} fill="#000" />
            ) : (
              <Play color="#000" size={32} fill="#000" />
            )}
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.actionButton}
            onPress={() => {
              if (playingClip) {
                setTrimClip(playingClip);
                setIsTrimMode(true);
                setIsPlaying(false);
              }
            }}
            disabled={!currentVideoUri}
          >
            <Scissors color="#FFF" size={24} />
            <Text style={styles.actionText}>Trim</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Trim Edit Mode Screen */}
      {isTrimMode && trimClip && (
        <Animated.View style={styles.trimScreen}>
           <View style={[styles.drawerHeader, { paddingTop: Math.max(insets.top, 20), paddingHorizontal: 24 }]}>
              <TouchableOpacity onPress={() => setIsTrimMode(false)} style={styles.closeButton}>
                 <X color="#FFF" size={24} />
              </TouchableOpacity>
              <View style={styles.headerTitleContainer}>
                 <Scissors color="#FFF" size={20} />
                 <Text style={styles.headerTitle}>Trim Clip</Text>
              </View>
              <TouchableOpacity onPress={applyTrim} style={styles.applyButton}>
                 <Text style={styles.applyButtonText}>Apply</Text>
              </TouchableOpacity>
           </View>
           
           <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <View style={styles.trimSliderContainer}>
                 {/* Playing Video INSIDE the trim frame */}
                 <Video 
                   ref={trimVideoRef}
                   source={{ uri: trimClip.uri }}
                   style={StyleSheet.absoluteFill}
                   resizeMode="cover"
                   paused={false}
                   repeat
                 />

                 {/* Dimmed Areas (Outside Trim) */}
                 <View style={[styles.trimTrackBackground, { width: trimLeft }]} />
                 <View style={[styles.trimTrackBackground, { left: trimRight, right: 0 }]} />

                 {/* Active Yellow Frame */}
                 <View style={[styles.trimTrackActive, { left: trimLeft, width: trimRight - trimLeft }]} />
                 
                 {/* Handles */}
                 <View style={[styles.trimHandleLeft, { left: trimLeft }]} {...leftTrimResponder.panHandlers}>
                   <View style={styles.trimHandleGrip} />
                 </View>
                 <View style={[styles.trimHandleRight, { left: trimRight - 20 }]} {...rightTrimResponder.panHandlers}>
                   <View style={styles.trimHandleGrip} />
                 </View>
              </View>
              <Text style={styles.trimHelpText}>Drag handles to trim. Video plays inside the frame.</Text>
           </View>
        </Animated.View>
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  emptyVideoPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    color: '#888',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  helperText: {
    color: '#555',
    fontSize: 14,
  },
  playPauseHitArea: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  centerIconContainer: {
    width: 96,
    height: 96,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrubOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
  },
  timecodeGlass: {
    paddingHorizontal: 32,
    paddingVertical: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
  },
  timecodeText: {
    color: '#FFF',
    fontSize: 48,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    letterSpacing: 2,
  },
  assetsDrawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: width * 0.85,
    backgroundColor: 'rgba(20, 20, 20, 0.98)',
    borderRightWidth: 1,
    borderColor: '#333',
    zIndex: 20,
    paddingHorizontal: 20,
    shadowColor: '#000',
    shadowOffset: { width: 10, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 30,
  },
  drawerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  drawerTitle: {
    color: '#FFF',
    fontSize: 24,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  assetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingBottom: 40,
  },
  assetItem: {
    width: '46%',
    aspectRatio: 9/16,
    backgroundColor: '#222',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  assetText: {
    color: '#666',
    marginTop: 8,
    fontSize: 14,
    fontWeight: '500',
  },
  mockAssetItem: {
    width: '46%',
    aspectRatio: 9/16,
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  selectedAssetItem: {
    borderColor: '#FFF',
  },
  selectedOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  thumbnailLabel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 6,
    alignItems: 'center',
  },
  thumbnailLabelText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 16,
    zIndex: 10,
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    marginLeft: -8,
  },
  headerTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  iconButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  bottomControls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    paddingTop: 40,
    zIndex: 10,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  timelineWrapper: {
    height: 60,
    backgroundColor: '#111',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    flex: 1,
    marginRight: 12,
  },
  sideAddButton: {
    width: 44,
    height: 60,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sideRewindButton: {
    width: 44,
    height: 60,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  timelineTrackLayout: {
    flexDirection: 'row',
    height: '100%',
    width: '100%',
  },
  timelineScrollContent: {
    paddingHorizontal: 0,
    alignItems: 'center',
    flexDirection: 'row',
  },
  emptyTimeline: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1a1a',
  },
  emptyTimelineText: {
    color: '#888',
    fontSize: 12,
  },
  timelineClipTrack: {
    height: '100%',
    borderRightWidth: 1,
    borderColor: '#000',
    overflow: 'hidden',
    backgroundColor: '#222',
  },
  timelineClip: {
    width: 80,
    height: 58,
    borderRightWidth: 1,
    borderColor: '#000',
    overflow: 'hidden',
    backgroundColor: '#222',
  },
  timelineClipActive: {
    borderColor: '#FFF',
    borderWidth: 2,
  },
  timelineClipOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#FFF',
    marginLeft: -1,
    shadowColor: '#FFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    zIndex: 10,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actionButton: {
    alignItems: 'center',
    gap: 6,
    width: 60,
  },
  actionText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '500',
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#FFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
  },
  trimScreen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.95)',
    zIndex: 999,
    elevation: 99,
  },
  trimSliderContainer: {
    height: 240,
    width: width - 48,
    backgroundColor: '#111',
    borderRadius: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  applyButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFD700',
    borderRadius: 20,
  },
  applyButtonText: {
    color: '#000',
    fontWeight: 'bold',
    fontSize: 16,
  },
  trimTrackBackground: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.85)',
  },
  trimTrackActive: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderTopWidth: 4,
    borderBottomWidth: 4,
    borderColor: '#FFD700',
  },
  trimHandleLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 20,
    backgroundColor: '#FFD700',
    borderTopLeftRadius: 16,
    borderBottomLeftRadius: 16,
    zIndex: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trimHandleRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 20,
    backgroundColor: '#FFD700',
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    zIndex: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trimHandleGrip: {
    width: 4,
    height: 24,
    backgroundColor: '#000',
    borderRadius: 2,
  },
  trimHelpText: {
    color: '#888',
    textAlign: 'center',
    marginTop: 20,
  },
});
