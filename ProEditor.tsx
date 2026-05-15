import React from 'react';
import { View, Text, StyleSheet, Dimensions, TouchableOpacity, ScrollView, PanResponder } from 'react-native';
import Video from 'react-native-video';
import { Play, Pause, Scissors, Copy, Trash2, Wand2, Plus, Music, ListVideo, SkipBack } from 'lucide-react-native';

interface ProEditorProps {
  currentVideoUri: string | null;
  isPlaying: boolean;
  togglePlayPause: () => void;
  timelineTime: number;
  videoAssets: any[];
  handlePickVideo: () => void;
  selectAsset: (asset: any) => void;
  timelineClips: any[];
  totalTimelineDuration: number;
  splitClip: (id: string) => void;
  deleteClip: (id: string) => void;
  undoAction: () => void;
  toggleTransitions: (ids: string[]) => void;
  updateTransitionDuration: (id: string, duration: number) => void;
  audioClipsA1: any[];
  detachAudio: (id: string) => void;
  onVideoProgress: (data: any) => void;
  onVideoEnd: () => void;
  seekToTime: (time: number) => void;
}

export default function ProEditor({ currentVideoUri, isPlaying, togglePlayPause, timelineTime, videoAssets, handlePickVideo, selectAsset, timelineClips, totalTimelineDuration, splitClip, deleteClip, undoAction, toggleTransitions, updateTransitionDuration, audioClipsA1, detachAudio, onVideoProgress, onVideoEnd, seekToTime }: ProEditorProps) {
  const { width, height } = Dimensions.get('window');
  // In landscape, height is the shorter dimension.
  const previewWidth = height * (9 / 16); 
  const [showAssets, setShowAssets] = React.useState(false);
  const [selectedClipIds, setSelectedClipIds] = React.useState<string[]>([]);
  const [showUndoToast, setShowUndoToast] = React.useState(false);
  const [editingTransitionId, setEditingTransitionId] = React.useState<string | null>(null);

  const isMultiSelectMode = selectedClipIds.length > 0;

  const handleActionWithUndo = (action: () => void) => {
    action();
    setSelectedClipIds([]);
    setShowUndoToast(true);
    setTimeout(() => setShowUndoToast(false), 4000); // Hide after 4s
  };

  const handleClipPress = (clipId: string) => {
    if (isMultiSelectMode) {
      // Toggle selection in multi-select mode
      setSelectedClipIds(prev => prev.includes(clipId) ? prev.filter(id => id !== clipId) : [...prev, clipId]);
    } else {
      // Single select toggle
      setSelectedClipIds(prev => prev[0] === clipId ? [] : [clipId]);
    }
  };

  const handleClipLongPress = (clipId: string) => {
    if (!isMultiSelectMode) {
      setSelectedClipIds([clipId]);
    }
  };

  const rulerResponder = React.useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        // paddingLeft is 60, so timeline 0 starts at x=60
        const x = evt.nativeEvent.locationX - 60;
        seekToTime(Math.max(0, x / 50));
      },
      onPanResponderMove: (evt) => {
        const x = evt.nativeEvent.locationX - 60;
        seekToTime(Math.max(0, x / 50));
      },
    })
  ).current;

  return (
    <View style={styles.container}>
      {/* Left Column: Preview */}
      <View style={[styles.leftColumn, { width: previewWidth }]}>
        
        {/* Top: 9:16 Vertical Video Preview */}
        <View style={styles.previewContainer}>
          {currentVideoUri ? (
            <Video
              source={{ uri: currentVideoUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              paused={!isPlaying}
              onProgress={onVideoProgress}
              onEnd={onVideoEnd}
              repeat={false}
            />
          ) : (
            <View style={styles.emptyPreview}>
              <Text style={styles.emptyText}>No Media</Text>
            </View>
          )}
        </View>
      </View>

      {/* Right: Pro Multitrack Timeline */}
      <View style={styles.timelineContainer}>
        
        {/* Toolbar */}
        <View style={styles.toolbar}>
          <View style={{flexDirection: 'row', alignItems: 'center'}}>
            <TouchableOpacity style={styles.assetsBtn} onPress={() => setShowAssets(!showAssets)}>
              <ListVideo color="#FFF" size={20} />
              <Text style={styles.assetsBtnText}>Assets</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.toolbarActions}>
             {isMultiSelectMode ? (
               <TouchableOpacity 
                 style={{backgroundColor: '#3b82f6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6}}
                 onPress={() => handleActionWithUndo(() => toggleTransitions(selectedClipIds))}
               >
                 <Text style={{color: '#FFF', fontSize: 12, fontWeight: 'bold'}}>Toggle Transitions</Text>
               </TouchableOpacity>
             ) : (
               <Text style={{color: '#666', fontSize: 12}}>Long press to select multiple</Text>
             )}
          </View>
        </View>

        {/* Floating Assets Modal */}
        {showAssets && (
          <View style={styles.floatingAssets}>
            <View style={styles.mediaPoolHeader}>
              <Text style={styles.mediaPoolTitle}>Assets ({videoAssets.length})</Text>
              <TouchableOpacity onPress={handlePickVideo}>
                <Plus color="#FFF" size={20} />
              </TouchableOpacity>
            </View>
            <ScrollView horizontal style={styles.mediaPoolScroll}>
              {videoAssets.map((asset, index) => (
                <TouchableOpacity key={index} style={styles.mediaPoolItem} onPress={() => { selectAsset(asset); setShowAssets(false); }}>
                  <Video source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} paused muted resizeMode="cover" />
                  <View style={styles.mediaPoolItemOverlay}>
                    <Text style={styles.mediaPoolItemText}>Clip {index + 1}</Text>
                  </View>
                </TouchableOpacity>
              ))}
              {videoAssets.length === 0 && (
                <View style={styles.emptyMediaPool}>
                  <Text style={styles.emptyText}>Tap + to add</Text>
                </View>
              )}
            </ScrollView>
          </View>
        )}

        {/* Tracks Area */}
        <ScrollView style={styles.tracksScroll} contentContainerStyle={styles.tracksContent}>
          {/* Time Ruler (Touchable for scrubbing) */}
          <View style={styles.timeRuler} {...rulerResponder.panHandlers}>
            <Text style={styles.rulerText}>00:00</Text>
            {Array.from({length: Math.ceil(totalTimelineDuration / 5) + 1}).map((_, i) => {
              if (i === 0) return null;
              return (
                <Text key={i} style={[styles.rulerText, { position: 'absolute', left: 60 + (i * 5 * 50) }]}>
                  00:{(i * 5).toString().padStart(2, '0')}
                </Text>
              )
            })}
          </View>

          {/* V2 Track (PIP, Overlays, Text) */}
          <View style={styles.trackRow}>
            <View style={styles.trackHeader}>
              <ListVideo color="#888" size={16} />
              <Text style={styles.trackName}>V2</Text>
            </View>
            <View style={styles.trackContent}>
              {/* Dummy Clip */}
              <View style={[styles.clip, styles.clipOverlay, { left: 50, width: 100 }]}>
                 <Text style={styles.clipText}>AI Effect</Text>
              </View>
            </View>
          </View>

          {/* V1 Track (Main Video) */}
          <View style={styles.trackRow}>
            <View style={styles.trackHeader}>
              <ListVideo color="#888" size={16} />
              <Text style={styles.trackName}>V1</Text>
            </View>
            <View style={styles.trackContent}>
              {timelineClips.length === 0 ? (
                <Text style={{color: '#555', fontSize: 12, marginLeft: 16}}>Tap an asset to add to V1</Text>
              ) : (
                timelineClips.map((clip, idx) => {
                  const leftPos = (clip.startTime || idx * 5) * 50; 
                  const clipWidth = (clip.duration || 5) * 50;
                  const isSelected = selectedClipIds.includes(clip.id);
                  return (
                    <TouchableOpacity 
                      key={clip.id + idx} 
                      style={[styles.clip, styles.clipMain, { left: leftPos, width: clipWidth }, isSelected && styles.clipSelected]}
                      onPress={() => handleClipPress(clip.id)}
                      onLongPress={() => handleClipLongPress(clip.id)}
                      activeOpacity={0.8}
                    >
                       {/* Transition Indicator */}
                       {clip.hasTransition && idx > 0 && (
                         <TouchableOpacity 
                           style={styles.transitionIndicator}
                           onPress={(e) => {
                             e.stopPropagation();
                             setEditingTransitionId(clip.id);
                           }}
                         >
                           <Text style={{fontSize: 8, color: '#000', fontWeight: 'bold'}}>X</Text>
                         </TouchableOpacity>
                       )}
                       
                       <Text style={styles.clipText} numberOfLines={1}>
                         {isSelected && isMultiSelectMode ? '✅ ' : ''}
                         {clip.isMuted ? '🔇 ' : ''}
                         Clip {idx + 1}
                       </Text>
                       
                       {/* Context Menu (Only show if exactly ONE clip is selected, bulk actions go to Toolbar) */}
                       {isSelected && selectedClipIds.length === 1 && (
                         <View style={styles.contextMenu}>
                           <TouchableOpacity style={styles.contextBtn} onPress={() => handleActionWithUndo(() => splitClip(clip.id))}>
                             <Scissors color="#FFF" size={16} />
                           </TouchableOpacity>
                           <TouchableOpacity style={styles.contextBtn} onPress={() => handleActionWithUndo(() => detachAudio(clip.id))}>
                             <Music color="#FFF" size={16} />
                           </TouchableOpacity>
                           <TouchableOpacity style={styles.contextBtn} onPress={() => handleActionWithUndo(() => toggleTransitions([clip.id]))}>
                             <Wand2 color="#FFF" size={16} />
                           </TouchableOpacity>
                           <View style={styles.dividerSmall} />
                           <TouchableOpacity style={styles.contextBtn} onPress={() => handleActionWithUndo(() => deleteClip(clip.id))}>
                             <Trash2 color="#ef4444" size={16} />
                           </TouchableOpacity>
                         </View>
                       )}
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
          </View>

          {/* A1 Track (Main Audio) */}
          <View style={styles.trackRow}>
            <View style={styles.trackHeader}>
              <Music color="#888" size={16} />
              <Text style={styles.trackName}>A1</Text>
            </View>
            <View style={styles.trackContent}>
              {audioClipsA1.length === 0 ? (
                <Text style={{color: '#555', fontSize: 12, marginLeft: 16}}>Detach audio to A1</Text>
              ) : (
                audioClipsA1.map((clip, idx) => {
                  const leftPos = (clip.startTime || 0) * 50; 
                  const clipWidth = (clip.duration || 5) * 50;
                  return (
                    <View key={clip.id + idx} style={[styles.clip, styles.clipAudioMain, { left: leftPos, width: clipWidth }]}>
                       <Text style={styles.clipText} numberOfLines={1}>🎵 Audio {idx + 1}</Text>
                    </View>
                  );
                })
              )}
            </View>
          </View>

          {/* A2 Track (Audio from V2) */}
          <View style={styles.trackRow}>
            <View style={styles.trackHeader}>
              <Music color="#888" size={16} />
              <Text style={styles.trackName}>A2</Text>
            </View>
            <View style={styles.trackContent}>
              <View style={[styles.clip, styles.clipAudioMain, { left: 50, width: 100, backgroundColor: '#064e3b', borderColor: '#10b981' }]}>
                 <Text style={styles.clipText}>Audio (V2)</Text>
              </View>
            </View>
          </View>

          {/* BGM Track */}
          <View style={styles.trackRow}>
            <View style={styles.trackHeader}>
              <Music color="#888" size={16} />
              <Text style={styles.trackName}>BGM</Text>
            </View>
            <View style={styles.trackContent}>
              <TouchableOpacity style={styles.addBgmBtn}>
                <Plus color="#888" size={20} />
                <Text style={styles.addBgmText}>Add BGM</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Playhead (Offset by 60px for track headers) */}
          <View style={[styles.playhead, { left: (timelineTime * 50) + 60 }]} />
        </ScrollView>

        {/* Floating Play Button for Right Thumb */}
        <TouchableOpacity style={styles.floatingPlayBtn} onPress={togglePlayPause}>
          {isPlaying ? <Pause color="#000" size={28} fill="#000" /> : <Play color="#000" size={28} fill="#000" style={{marginLeft: 4}} />}
        </TouchableOpacity>

        {/* Floating Rewind Button */}
        <TouchableOpacity style={styles.floatingRewindBtn} onPress={() => seekToTime(0)}>
          <SkipBack color="#000" size={20} fill="#000" />
        </TouchableOpacity>

        {/* Floating Undo Toast */}
        {showUndoToast && (
          <View style={styles.undoToast}>
            <Text style={styles.undoText}>Action applied</Text>
            <TouchableOpacity style={styles.undoBtn} onPress={() => { undoAction(); setShowUndoToast(false); }}>
              <Text style={styles.undoBtnText}>↩️ Undo</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Transition Settings Modal */}
        {editingTransitionId && (
          <View style={styles.transitionModal}>
            <Text style={{color: '#FFF', fontWeight: 'bold', marginBottom: 8}}>Transition Depth</Text>
            <View style={{flexDirection: 'row', gap: 8}}>
              {[0.2, 0.5, 1.0, 1.5, 2.0].map(dur => (
                <TouchableOpacity 
                  key={dur} 
                  style={styles.presetBtn}
                  onPress={() => {
                    handleActionWithUndo(() => updateTransitionDuration(editingTransitionId, dur));
                    setEditingTransitionId(null);
                  }}
                >
                  <Text style={{color: '#FFF', fontSize: 12}}>{dur}s</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={{position: 'absolute', top: 8, right: 8}} onPress={() => setEditingTransitionId(null)}>
              <Text style={{color: '#888'}}>X</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#000',
  },
  leftColumn: {
    height: '100%',
    flexDirection: 'column',
    borderRightWidth: 1,
    borderRightColor: '#333',
  },
  previewContainer: {
    flex: 1,
    backgroundColor: '#111',
    position: 'relative',
  },
  emptyPreview: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    color: '#666',
    fontWeight: 'bold',
  },
  floatingPlayBtn: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
  },
  floatingRewindBtn: {
    position: 'absolute',
    bottom: 24,
    right: 96, // Placed to the left of Play button
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
  },
  timecodeBadge: {
    position: 'absolute',
    top: 20,
    right: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  timecodeText: {
    color: '#FFF',
    fontFamily: 'Courier',
    fontWeight: 'bold',
  },
  undoToast: {
    position: 'absolute',
    bottom: 30,
    alignSelf: 'center',
    backgroundColor: '#333',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
  },
  undoText: {
    color: '#FFF',
    fontSize: 14,
    marginRight: 12,
  },
  undoBtn: {
    backgroundColor: '#444',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  undoBtnText: {
    color: '#3b82f6',
    fontWeight: 'bold',
    fontSize: 14,
  },
  timelineContainer: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    flexDirection: 'column',
  },
  toolbar: {
    height: 50,
    backgroundColor: '#252525',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  toolbarTitle: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 16,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toolBtn: {
    padding: 8,
    marginLeft: 8,
    backgroundColor: '#333',
    borderRadius: 6,
  },
  divider: {
    width: 1,
    height: 24,
    backgroundColor: '#555',
    marginHorizontal: 12,
  },
  tracksScroll: {
    flex: 1,
  },
  tracksContent: {
    paddingBottom: 40,
  },
  timeRuler: {
    height: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 60, // offset for track headers
    borderLeftColor: '#555',
    justifyContent: 'flex-start',
  },
  rulerText: {
    color: '#888',
    fontSize: 10,
    marginLeft: 4,
    marginTop: -14,
  },
  trackRow: {
    height: 70,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  trackHeader: {
    width: 60,
    backgroundColor: '#202020',
    borderRightWidth: 1,
    borderRightColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trackName: {
    color: '#888',
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 4,
  },
  trackContent: {
    flex: 1,
    backgroundColor: '#151515',
    position: 'relative',
    justifyContent: 'center',
  },
  clip: {
    position: 'absolute',
    height: 50,
    borderRadius: 6,
    justifyContent: 'center',
    paddingHorizontal: 8,
    overflow: 'visible', // Changed to visible for context menu
  },
  clipSelected: {
    borderColor: '#FFF',
    borderWidth: 2,
    shadowColor: '#3b82f6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
  },
  clipMain: {
    backgroundColor: '#1e3a8a',
    borderWidth: 1,
    borderColor: '#3b82f6',
  },
  contextMenu: {
    position: 'absolute',
    top: -45, // Hover above the clip
    left: '50%',
    marginLeft: -60, // Center it roughly
    width: 120,
    height: 40,
    backgroundColor: '#333',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 5,
    zIndex: 200,
  },
  contextBtn: {
    padding: 8,
  },
  transitionIndicator: {
    position: 'absolute',
    left: -12, // Half of overlap width visually
    top: 15,
    width: 24,
    height: 20,
    backgroundColor: '#fbbf24',
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 5,
    borderWidth: 1,
    borderColor: '#000',
  },
  dividerSmall: {
    width: 1,
    height: 20,
    backgroundColor: '#555',
  },
  clipOverlay: {
    backgroundColor: '#831843',
    borderWidth: 1,
    borderColor: '#f43f5e',
  },
  clipAudioMain: {
    backgroundColor: '#064e3b',
    borderWidth: 1,
    borderColor: '#10b981',
  },
  clipText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  addBgmBtn: {
    marginLeft: 20,
    height: 50,
    width: 150,
    borderWidth: 1,
    borderColor: '#555',
    borderStyle: 'dashed',
    borderRadius: 6,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBgmText: {
    color: '#888',
    marginLeft: 8,
    fontWeight: 'bold',
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#ef4444',
    zIndex: 10,
  },
  floatingAssets: {
    position: 'absolute',
    top: 50, // Below toolbar
    left: 0,
    width: 300,
    height: 120,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    borderRightWidth: 1,
    borderRightColor: '#333',
    padding: 8,
    zIndex: 100,
  },
  assetsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3b82f6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  assetsBtnText: {
    color: '#FFF',
    fontWeight: 'bold',
    marginLeft: 6,
    fontSize: 12,
  },
  mediaPoolHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  mediaPoolTitle: {
    color: '#888',
    fontSize: 12,
    fontWeight: 'bold',
  },
  mediaPoolScroll: {
    flex: 1,
  },
  mediaPoolItem: {
    width: 80,
    height: '100%',
    backgroundColor: '#222',
    marginRight: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  mediaPoolItemOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    padding: 2,
  },
  mediaPoolItemText: {
    color: '#FFF',
    fontSize: 8,
    textAlign: 'center',
  },
  emptyMediaPool: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
