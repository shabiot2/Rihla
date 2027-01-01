"""Dash cam of رحلة (both apps): the cameras on the unit record the road non-stop, in clips of a few minutes. Written
as Dalvik code like app_code.py.

Java equivalent (for reference):
  class Cam extends Service                       // a foreground service: it records with the app out of sight
    onStartCommand: notification (its text comes from the page), the settings from SharedPreferences "cam"
      (on, ids "0,1", a audio 0/1, ms clip length, cap bytes for all clips, x notification text), a HandlerThread,
      one Rec per camera. START_STICKY: Android starts it again if it is killed.
    note(id, s): SharedPreferences "cam" s<id> = "<time> <s>" (what the page shows)
  class Rec implements Runnable, MediaRecorder.OnInfoListener, MediaRecorder.OnErrorListener   // one camera
    start(): clean the folder (oldest clips out while over the room or under 1 GB free), Camera.open(id),
      preview on a SurfaceTexture, MediaRecorder with the camera's 720p (else best) profile, a clip of ms, then
      onInfo(max duration) starts the next one. Any failure: stop, note it, try again in 15 s.
  class Boot extends BroadcastReceiver            // the unit starts: the dash cam starts again if it was on
  Main.cam(arg): list | st | perm[|a] | dir | on|ids|a|ms|cap|x | off | rm|clips/NAME | keep
Clips: DCIM/Rihla/clips/yyyyMMdd_HHmmss_c<id>.mp4, kept ones in DCIM/Rihla/saved (never removed by the loop)."""
from dex import ClassDef, ACC_PUBLIC, ACC_STATIC
import dexcheck

CAM = 'Lcom/carnav/camry/Cam;'
REC = 'Lcom/carnav/camry/Rec;'
BOOT = 'Lcom/carnav/camry/Boot;'
MR = 'Landroid/media/MediaRecorder;'
CP = 'Landroid/media/CamcorderProfile;'
HW = 'Landroid/hardware/Camera;'
SP = 'Landroid/content/SharedPreferences;'
ED = 'Landroid/content/SharedPreferences$Editor;'
SB = 'Ljava/lang/StringBuilder;'
APPEND_S = 'Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;'

dexcheck.SUPER.update({
    CAM: 'Landroid/app/Service;', REC: 'Ljava/lang/Object;', BOOT: 'Landroid/content/BroadcastReceiver;',
    MR: 'Ljava/lang/Object;', CP: 'Ljava/lang/Object;', HW: 'Ljava/lang/Object;',
    'Landroid/hardware/Camera$CameraInfo;': 'Ljava/lang/Object;',
    'Landroid/graphics/SurfaceTexture;': 'Ljava/lang/Object;', 'Landroid/view/Surface;': 'Ljava/lang/Object;',
    'Landroid/os/Handler;': 'Ljava/lang/Object;', 'Landroid/os/HandlerThread;': 'Ljava/lang/Thread;',
    'Landroid/os/Looper;': 'Ljava/lang/Object;', 'Ljava/util/ArrayList;': 'Ljava/util/AbstractList;',
    'Ljava/util/AbstractList;': 'Ljava/util/AbstractCollection;',
    'Ljava/text/SimpleDateFormat;': 'Ljava/text/DateFormat;', 'Ljava/text/DateFormat;': 'Ljava/text/Format;',
    'Ljava/text/Format;': 'Ljava/lang/Object;', 'Ljava/util/Date;': 'Ljava/lang/Object;',
    'Ljava/util/Locale;': 'Ljava/lang/Object;', 'Ljava/util/Arrays;': 'Ljava/lang/Object;',
    'Landroid/os/Environment;': 'Ljava/lang/Object;',
})
dexcheck.IFACE |= {'Ljava/lang/Runnable;', 'Landroid/media/MediaRecorder$OnInfoListener;',
                   'Landroid/media/MediaRecorder$OnErrorListener;', SP, ED}
dexcheck.IMPLS[REC] = {'Ljava/lang/Runnable;', 'Landroid/media/MediaRecorder$OnInfoListener;',
                       'Landroid/media/MediaRecorder$OnErrorListener;'}
dexcheck.IMPLS['Ljava/util/ArrayList;'] = {'Ljava/util/List;', 'Ljava/util/Collection;'}

# the folder: DCIM/Rihla (v_out = the File)
BASE = '''
        sget-object {t}, Landroid/os/Environment;->DIRECTORY_DCIM:Ljava/lang/String;
        invoke-static {{{t}}}, Landroid/os/Environment;->getExternalStoragePublicDirectory(Ljava/lang/String;)Ljava/io/File;
        move-result-object {t}
        new-instance {o}, Ljava/io/File;
        const-string {s}, "Rihla"
        invoke-direct {{{o}, {t}, {s}}}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
'''
# SharedPreferences "cam" of a Context (v_out)
PREFS = '''
        const-string {o}, "cam"
        const/4 {z}, 0
        invoke-virtual {{{ctx}, {o}, {z}}}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;
        move-result-object {o}
'''
# start the Cam service from a Context (the settings are already in the preferences)
START = '''
        new-instance {i}, Landroid/content/Intent;
        invoke-direct {{{i}}}, Landroid/content/Intent;-><init>()V
        const-string {a}, "APP_ID"
        const-string {b}, "com.carnav.camry.Cam"
        invoke-virtual {{{i}, {a}, {b}}}, Landroid/content/Intent;->setClassName(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;
        sget {a}, Landroid/os/Build$VERSION;->SDK_INT:I
        const/16 {b}, 26
        if-lt {a}, {b}, :{lbl}old
        invoke-virtual {{{ctx}, {i}}}, Landroid/content/Context;->startForegroundService(Landroid/content/Intent;)Landroid/content/ComponentName;
        goto :{lbl}ok
        :{lbl}old
        invoke-virtual {{{ctx}, {i}}}, Landroid/content/Context;->startService(Landroid/content/Intent;)Landroid/content/ComponentName;
        :{lbl}ok
'''


def cam_classes(app_id, main):
    start = lambda ctx, i, a, b, lbl: START.format(ctx=ctx, i=i, a=a, b=b, lbl=lbl).replace('APP_ID', app_id)

    # ------------------------------------------------------------------ Rec: one camera
    rec = ClassDef(REC, 'Ljava/lang/Object;', ['Ljava/lang/Runnable;', 'Landroid/media/MediaRecorder$OnInfoListener;',
                                                'Landroid/media/MediaRecorder$OnErrorListener;'])
    for n, t in (('sv', CAM), ('id', 'I'), ('au', 'I'), ('ms', 'I'), ('cap', 'J'), ('dir', 'Ljava/io/File;'),
                 ('hd', 'Landroid/os/Handler;'), ('on', 'I'), ('cm', HW), ('mr', MR), ('st', 'Landroid/graphics/SurfaceTexture;')):
        rec.field(n, t)
    R = lambda f, t: 'Lcom/carnav/camry/Rec;->%s:%s' % (f, t)

    rec.method('<init>', [CAM, 'I'], 'V', 4, '''
        invoke-direct {p0}, Ljava/lang/Object;-><init>()V
        iput-object p1, p0, %s
        iput p2, p0, %s
        const/4 v0, 1
        iput v0, p0, %s
        return-void
    ''' % (R('sv', CAM), R('id', 'I'), R('on', 'I')))

    rec.method('run', [], 'V', 2, '''
        iget v0, p0, %s
        if-eqz v0, :off
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->start()V
        return-void
        :off
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->stop()V
        return-void
    ''' % R('on', 'I'))

    rec.method('go', [], 'V', 2, '''
        iget-object v0, p0, %s
        invoke-virtual {v0, p0}, Landroid/os/Handler;->post(Ljava/lang/Runnable;)Z
        return-void
    ''' % R('hd', 'Landroid/os/Handler;'))

    rec.method('end', [], 'V', 2, '''
        const/4 v0, 0
        iput v0, p0, %s
        iget-object v0, p0, %s
        invoke-virtual {v0, p0}, Landroid/os/Handler;->removeCallbacks(Ljava/lang/Runnable;)V
        invoke-virtual {v0, p0}, Landroid/os/Handler;->post(Ljava/lang/Runnable;)Z
        return-void
    ''' % (R('on', 'I'), R('hd', 'Landroid/os/Handler;')))

    rec.method('later', [], 'V', 4, '''
        iget v0, p0, %s
        if-eqz v0, :no
        iget-object v0, p0, %s
        invoke-virtual {v0, p0}, Landroid/os/Handler;->removeCallbacks(Ljava/lang/Runnable;)V
        const-wide/16 v1, 15000
        invoke-virtual {v0, p0, v1, v2}, Landroid/os/Handler;->postDelayed(Ljava/lang/Runnable;J)Z
        :no
        return-void
    ''' % (R('on', 'I'), R('hd', 'Landroid/os/Handler;')))

    rec.method('note', ['Ljava/lang/String;'], 'V', 4, '''
        iget-object v0, p0, %s
        iget v1, p0, %s
        invoke-virtual {v0, v1, p1}, Lcom/carnav/camry/Cam;->note(ILjava/lang/String;)V
        return-void
    ''' % (R('sv', CAM), R('id', 'I')))

    rec.method('stop', [], 'V', 3, '''
        iget-object v0, p0, %(mr)s
        if-eqz v0, :cam
        :a_s
        invoke-virtual {v0}, Landroid/media/MediaRecorder;->stop()V
        :a_e
        goto :a_ok
        :a_h
        move-exception v1
        :a_ok
        :b_s
        invoke-virtual {v0}, Landroid/media/MediaRecorder;->release()V
        :b_e
        goto :b_ok
        :b_h
        move-exception v1
        :b_ok
        const/4 v0, 0
        iput-object v0, p0, %(mr)s
        :cam
        iget-object v0, p0, %(cm)s
        if-eqz v0, :tex
        :c_s
        invoke-virtual {v0}, Landroid/hardware/Camera;->lock()V
        :c_e
        goto :c_ok
        :c_h
        move-exception v1
        :c_ok
        :d_s
        invoke-virtual {v0}, Landroid/hardware/Camera;->stopPreview()V
        :d_e
        goto :d_ok
        :d_h
        move-exception v1
        :d_ok
        :e_s
        invoke-virtual {v0}, Landroid/hardware/Camera;->release()V
        :e_e
        goto :e_ok
        :e_h
        move-exception v1
        :e_ok
        const/4 v0, 0
        iput-object v0, p0, %(cm)s
        :tex
        iget-object v0, p0, %(st)s
        if-eqz v0, :end
        :f_s
        invoke-virtual {v0}, Landroid/graphics/SurfaceTexture;->release()V
        :f_e
        goto :f_ok
        :f_h
        move-exception v1
        :f_ok
        const/4 v0, 0
        iput-object v0, p0, %(st)s
        :end
        return-void
        .catchall {:a_s .. :a_e} :a_h
        .catchall {:b_s .. :b_e} :b_h
        .catchall {:c_s .. :c_e} :c_h
        .catchall {:d_s .. :d_e} :d_h
        .catchall {:e_s .. :e_e} :e_h
        .catchall {:f_s .. :f_e} :f_h
    ''' % {'mr': R('mr', MR), 'cm': R('cm', HW), 'st': R('st', 'Landroid/graphics/SurfaceTexture;')})

    # DCIM/Rihla on the shared storage, where a file manager and a USB cable reach it; a unit with no shared storage
    # mounted keeps the clips inside the app (files/dashcam) so the dash cam still works
    rec.method('base', ['Landroid/content/Context;'], 'Ljava/io/File;', 5, '''
        :try_s
        sget-object v0, Landroid/os/Environment;->DIRECTORY_DCIM:Ljava/lang/String;
        invoke-static {v0}, Landroid/os/Environment;->getExternalStoragePublicDirectory(Ljava/lang/String;)Ljava/io/File;
        move-result-object v0
        new-instance v1, Ljava/io/File;
        const-string v2, "Rihla"
        invoke-direct {v1, v0, v2}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        new-instance v2, Ljava/io/File;
        const-string v3, "clips"
        invoke-direct {v2, v1, v3}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        invoke-virtual {v2}, Ljava/io/File;->mkdirs()Z
        invoke-virtual {v2}, Ljava/io/File;->isDirectory()Z
        move-result v3
        if-eqz v3, :inside
        return-object v1
        :try_e
        :inside
        invoke-virtual {p0}, Landroid/content/Context;->getFilesDir()Ljava/io/File;
        move-result-object v0
        new-instance v1, Ljava/io/File;
        const-string v2, "dashcam"
        invoke-direct {v1, v0, v2}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        return-object v1
        :h
        move-exception v0
        goto :inside
        .catchall {:try_s .. :try_e} :h
    ''', flags=ACC_PUBLIC | ACC_STATIC)

    # the oldest clips out while all of them take more than the room given, or less than 1 GB is left free;
    # the newest (the one being written) always stays
    rec.method('clean', ['Ljava/io/File;', 'J'], 'V', 15, '''
        :try_s
        invoke-virtual {p0}, Ljava/io/File;->listFiles()[Ljava/io/File;
        move-result-object v0
        if-eqz v0, :done
        check-cast v0, [Ljava/lang/Object;
        invoke-static {v0}, Ljava/util/Arrays;->sort([Ljava/lang/Object;)V
        array-length v1, v0
        const-wide/16 v2, 0
        const/4 v4, 0
        :sum
        if-ge v4, v1, :summed
        aget-object v5, v0, v4
        check-cast v5, Ljava/io/File;
        invoke-virtual {v5}, Ljava/io/File;->length()J
        move-result-wide v6
        add-long v2, v2, v6
        add-int/lit8 v4, v4, 1
        goto :sum
        :summed
        const/4 v4, 0
        add-int/lit8 v8, v1, -1
        :loop
        if-ge v4, v8, :done
        cmp-long v9, v2, p1
        if-gtz v9, :del
        invoke-virtual {p0}, Ljava/io/File;->getUsableSpace()J
        move-result-wide v6
        const-wide/32 v10, 0x40000000
        cmp-long v9, v6, v10
        if-gez v9, :done
        :del
        aget-object v5, v0, v4
        check-cast v5, Ljava/io/File;
        invoke-virtual {v5}, Ljava/io/File;->length()J
        move-result-wide v6
        invoke-virtual {v5}, Ljava/io/File;->delete()Z
        sub-long v2, v2, v6
        add-int/lit8 v4, v4, 1
        goto :loop
        :done
        :try_e
        return-void
        :h
        move-exception v0
        return-void
        .catchall {:try_s .. :try_e} :h
    ''', flags=ACC_PUBLIC | ACC_STATIC)

    rec.method('start', [], 'V', 13, '''
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->stop()V
        iget v0, p0, %(on)s
        if-eqz v0, :off
        :try_s
        iget-object v0, p0, %(dir)s
        invoke-virtual {v0}, Ljava/io/File;->mkdirs()Z
        iget-wide v1, p0, %(cap)s
        invoke-static {v0, v1, v2}, Lcom/carnav/camry/Rec;->clean(Ljava/io/File;J)V
        iget v3, p0, %(id)s
        invoke-static {v3}, Landroid/hardware/Camera;->open(I)Landroid/hardware/Camera;
        move-result-object v4
        iput-object v4, p0, %(cm)s
        new-instance v5, Landroid/graphics/SurfaceTexture;
        const/16 v6, 10
        invoke-direct {v5, v6}, Landroid/graphics/SurfaceTexture;-><init>(I)V
        iput-object v5, p0, %(st)s
        invoke-virtual {v4, v5}, Landroid/hardware/Camera;->setPreviewTexture(Landroid/graphics/SurfaceTexture;)V
        invoke-virtual {v4}, Landroid/hardware/Camera;->startPreview()V
        invoke-virtual {v4}, Landroid/hardware/Camera;->unlock()V
        new-instance v6, Landroid/media/MediaRecorder;
        invoke-direct {v6}, Landroid/media/MediaRecorder;-><init>()V
        iput-object v6, p0, %(mr)s
        invoke-virtual {v6, v4}, Landroid/media/MediaRecorder;->setCamera(Landroid/hardware/Camera;)V
        iget v7, p0, %(au)s
        if-eqz v7, :noaudio
        const/4 v8, 5
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setAudioSource(I)V
        :noaudio
        const/4 v8, 1
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setVideoSource(I)V
        const/4 v8, 5
        invoke-static {v3, v8}, Landroid/media/CamcorderProfile;->hasProfile(II)Z
        move-result v9
        if-nez v9, :hasp
        const/4 v8, 1
        :hasp
        invoke-static {v3, v8}, Landroid/media/CamcorderProfile;->get(II)Landroid/media/CamcorderProfile;
        move-result-object v9
        if-eqz v7, :silent
        invoke-virtual {v6, v9}, Landroid/media/MediaRecorder;->setProfile(Landroid/media/CamcorderProfile;)V
        goto :profiled
        :silent
        iget v8, v9, Landroid/media/CamcorderProfile;->fileFormat:I
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setOutputFormat(I)V
        iget v8, v9, Landroid/media/CamcorderProfile;->videoFrameRate:I
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setVideoFrameRate(I)V
        iget v8, v9, Landroid/media/CamcorderProfile;->videoFrameWidth:I
        iget v10, v9, Landroid/media/CamcorderProfile;->videoFrameHeight:I
        invoke-virtual {v6, v8, v10}, Landroid/media/MediaRecorder;->setVideoSize(II)V
        iget v8, v9, Landroid/media/CamcorderProfile;->videoBitRate:I
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setVideoEncodingBitRate(I)V
        iget v8, v9, Landroid/media/CamcorderProfile;->videoCodec:I
        invoke-virtual {v6, v8}, Landroid/media/MediaRecorder;->setVideoEncoder(I)V
        :profiled
        new-instance v8, Ljava/text/SimpleDateFormat;
        const-string v10, "yyyyMMdd_HHmmss"
        sget-object v11, Ljava/util/Locale;->US:Ljava/util/Locale;
        invoke-direct {v8, v10, v11}, Ljava/text/SimpleDateFormat;-><init>(Ljava/lang/String;Ljava/util/Locale;)V
        new-instance v10, Ljava/util/Date;
        invoke-direct {v10}, Ljava/util/Date;-><init>()V
        invoke-virtual {v8, v10}, Ljava/text/DateFormat;->format(Ljava/util/Date;)Ljava/lang/String;
        move-result-object v8
        new-instance v10, Ljava/lang/StringBuilder;
        invoke-direct {v10}, Ljava/lang/StringBuilder;-><init>()V
        invoke-virtual {v10, v8}, %(app)s
        const-string v8, "_c"
        invoke-virtual {v10, v8}, %(app)s
        invoke-virtual {v10, v3}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;
        const-string v8, ".mp4"
        invoke-virtual {v10, v8}, %(app)s
        invoke-virtual {v10}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v8
        new-instance v10, Ljava/io/File;
        iget-object v11, p0, %(dir)s
        invoke-direct {v10, v11, v8}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        invoke-virtual {v10}, Ljava/io/File;->getPath()Ljava/lang/String;
        move-result-object v10
        invoke-virtual {v6, v10}, Landroid/media/MediaRecorder;->setOutputFile(Ljava/lang/String;)V
        iget v10, p0, %(ms)s
        invoke-virtual {v6, v10}, Landroid/media/MediaRecorder;->setMaxDuration(I)V
        new-instance v10, Landroid/view/Surface;
        invoke-direct {v10, v5}, Landroid/view/Surface;-><init>(Landroid/graphics/SurfaceTexture;)V
        invoke-virtual {v6, v10}, Landroid/media/MediaRecorder;->setPreviewDisplay(Landroid/view/Surface;)V
        invoke-virtual {v6, p0}, Landroid/media/MediaRecorder;->setOnInfoListener(Landroid/media/MediaRecorder$OnInfoListener;)V
        invoke-virtual {v6, p0}, Landroid/media/MediaRecorder;->setOnErrorListener(Landroid/media/MediaRecorder$OnErrorListener;)V
        invoke-virtual {v6}, Landroid/media/MediaRecorder;->prepare()V
        invoke-virtual {v6}, Landroid/media/MediaRecorder;->start()V
        new-instance v10, Ljava/lang/StringBuilder;
        invoke-direct {v10}, Ljava/lang/StringBuilder;-><init>()V
        const-string v11, "rec "
        invoke-virtual {v10, v11}, %(app)s
        invoke-virtual {v10, v8}, %(app)s
        invoke-virtual {v10}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v10
        invoke-virtual {p0, v10}, Lcom/carnav/camry/Rec;->note(Ljava/lang/String;)V
        :try_e
        return-void
        :off
        return-void
        :h
        move-exception v0
        new-instance v1, Ljava/lang/StringBuilder;
        invoke-direct {v1}, Ljava/lang/StringBuilder;-><init>()V
        const-string v2, "err "
        invoke-virtual {v1, v2}, %(app)s
        invoke-virtual {v0}, Ljava/lang/Object;->toString()Ljava/lang/String;
        move-result-object v2
        invoke-virtual {v1, v2}, %(app)s
        invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v1
        invoke-virtual {p0, v1}, Lcom/carnav/camry/Rec;->note(Ljava/lang/String;)V
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->stop()V
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->later()V
        return-void
        .catchall {:try_s .. :try_e} :h
    ''' % {'on': R('on', 'I'), 'dir': R('dir', 'Ljava/io/File;'), 'cap': R('cap', 'J'), 'id': R('id', 'I'),
           'cm': R('cm', HW), 'st': R('st', 'Landroid/graphics/SurfaceTexture;'), 'mr': R('mr', MR), 'au': R('au', 'I'),
           'ms': R('ms', 'I'), 'app': APPEND_S})

    rec.method('onInfo', [MR, 'I', 'I'], 'V', 5, '''
        const/16 v0, 800
        if-eq p2, v0, :next
        const/16 v0, 801
        if-eq p2, v0, :next
        return-void
        :next
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->start()V
        return-void
    ''')

    rec.method('onError', [MR, 'I', 'I'], 'V', 6, '''
        new-instance v0, Ljava/lang/StringBuilder;
        invoke-direct {v0}, Ljava/lang/StringBuilder;-><init>()V
        const-string v1, "err recorder "
        invoke-virtual {v0, v1}, %s
        invoke-virtual {v0, p2}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;
        invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v0
        invoke-virtual {p0, v0}, Lcom/carnav/camry/Rec;->note(Ljava/lang/String;)V
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->stop()V
        invoke-virtual {p0}, Lcom/carnav/camry/Rec;->later()V
        return-void
    ''' % APPEND_S)

    # ------------------------------------------------------------------ Cam: the service
    cam = ClassDef(CAM, 'Landroid/app/Service;')
    cam.field('ht', 'Landroid/os/HandlerThread;')
    cam.field('recs', 'Ljava/util/ArrayList;')
    C = lambda f, t: 'Lcom/carnav/camry/Cam;->%s:%s' % (f, t)

    cam.method('<init>', [], 'V', 1, '''
        invoke-direct {p0}, Landroid/app/Service;-><init>()V
        return-void
    ''')
    cam.method('onBind', ['Landroid/content/Intent;'], 'Landroid/os/IBinder;', 3, '''
        const/4 v0, 0
        return-object v0
    ''')

    cam.method('note', ['I', 'Ljava/lang/String;'], 'V', 8, PREFS.format(o='v0', z='v1', ctx='p0') + '''
        invoke-interface {v0}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;
        move-result-object v0
        new-instance v1, Ljava/lang/StringBuilder;
        invoke-direct {v1}, Ljava/lang/StringBuilder;-><init>()V
        const-string v2, "s"
        invoke-virtual {v1, v2}, %(app)s
        invoke-virtual {v1, p1}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;
        invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v1
        new-instance v2, Ljava/lang/StringBuilder;
        invoke-direct {v2}, Ljava/lang/StringBuilder;-><init>()V
        invoke-static {}, Ljava/lang/System;->currentTimeMillis()J
        move-result-wide v3
        invoke-virtual {v2, v3, v4}, Ljava/lang/StringBuilder;->append(J)Ljava/lang/StringBuilder;
        const-string v3, " "
        invoke-virtual {v2, v3}, %(app)s
        invoke-virtual {v2, p2}, %(app)s
        invoke-virtual {v2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v2
        invoke-interface {v0, v1, v2}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
        invoke-interface {v0}, Landroid/content/SharedPreferences$Editor;->commit()Z
        return-void
    ''' % {'app': APPEND_S})

    cam.method('stopAll', [], 'V', 5, '''
        iget-object v0, p0, %(recs)s
        if-eqz v0, :thread
        invoke-virtual {v0}, Ljava/util/ArrayList;->size()I
        move-result v1
        const/4 v2, 0
        :loop
        if-ge v2, v1, :cleared
        invoke-virtual {v0, v2}, Ljava/util/ArrayList;->get(I)Ljava/lang/Object;
        move-result-object v3
        check-cast v3, Lcom/carnav/camry/Rec;
        invoke-virtual {v3}, Lcom/carnav/camry/Rec;->end()V
        add-int/lit8 v2, v2, 1
        goto :loop
        :cleared
        invoke-virtual {v0}, Ljava/util/ArrayList;->clear()V
        :thread
        iget-object v0, p0, %(ht)s
        if-eqz v0, :end
        invoke-virtual {v0}, Landroid/os/HandlerThread;->quitSafely()Z
        const/4 v0, 0
        iput-object v0, p0, %(ht)s
        :end
        return-void
    ''' % {'recs': C('recs', 'Ljava/util/ArrayList;'), 'ht': C('ht', 'Landroid/os/HandlerThread;')})

    cam.method('onDestroy', [], 'V', 3, '''
        invoke-virtual {p0}, Lcom/carnav/camry/Cam;->stopAll()V
        const/4 v0, -1
        const-string v1, "off"
        invoke-virtual {p0, v0, v1}, Lcom/carnav/camry/Cam;->note(ILjava/lang/String;)V
        invoke-super {p0}, Landroid/app/Service;->onDestroy()V
        return-void
    ''')

    cam.method('onStartCommand', ['Landroid/content/Intent;', 'I', 'I'], 'I', 15, PREFS.format(o='v10', z='v9', ctx='p0') + '''
        const-string v9, "x"
        const/4 v8, 0
        invoke-interface {v10, v9, v8}, Landroid/content/SharedPreferences;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
        move-result-object v9
        invoke-virtual {p0}, Landroid/app/Service;->getResources()Landroid/content/res/Resources;
        move-result-object v6
        const-string v7, "ic_menu_camera"
        const-string v8, "drawable"
        const-string v4, "android"
        invoke-virtual {v6, v7, v8, v4}, Landroid/content/res/Resources;->getIdentifier(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)I
        move-result v6
        if-nez v6, :icon
        invoke-virtual {p0}, Landroid/app/Service;->getApplicationInfo()Landroid/content/pm/ApplicationInfo;
        move-result-object v7
        iget v6, v7, Landroid/content/pm/ApplicationInfo;->icon:I
        :icon
        invoke-virtual {p0}, Landroid/app/Service;->getApplicationInfo()Landroid/content/pm/ApplicationInfo;
        move-result-object v7
        invoke-virtual {p0}, Landroid/app/Service;->getPackageManager()Landroid/content/pm/PackageManager;
        move-result-object v8
        invoke-virtual {v7, v8}, Landroid/content/pm/ApplicationInfo;->loadLabel(Landroid/content/pm/PackageManager;)Ljava/lang/CharSequence;
        move-result-object v3
        sget v0, Landroid/os/Build$VERSION;->SDK_INT:I
        const/16 v1, 26
        if-lt v0, v1, :old
        const-string v0, "notification"
        invoke-virtual {p0, v0}, Landroid/app/Service;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;
        move-result-object v0
        check-cast v0, Landroid/app/NotificationManager;
        new-instance v1, Landroid/app/NotificationChannel;
        const-string v2, "rihla"
        const/4 v4, 2
        invoke-direct {v1, v2, v3, v4}, Landroid/app/NotificationChannel;-><init>(Ljava/lang/String;Ljava/lang/CharSequence;I)V
        invoke-virtual {v0, v1}, Landroid/app/NotificationManager;->createNotificationChannel(Landroid/app/NotificationChannel;)V
        new-instance v5, Landroid/app/Notification$Builder;
        invoke-direct {v5, p0, v2}, Landroid/app/Notification$Builder;-><init>(Landroid/content/Context;Ljava/lang/String;)V
        goto :built
        :old
        new-instance v5, Landroid/app/Notification$Builder;
        invoke-direct {v5, p0}, Landroid/app/Notification$Builder;-><init>(Landroid/content/Context;)V
        :built
        invoke-virtual {v5, v6}, Landroid/app/Notification$Builder;->setSmallIcon(I)Landroid/app/Notification$Builder;
        invoke-virtual {v5, v3}, Landroid/app/Notification$Builder;->setContentTitle(Ljava/lang/CharSequence;)Landroid/app/Notification$Builder;
        invoke-virtual {v5, v9}, Landroid/app/Notification$Builder;->setContentText(Ljava/lang/CharSequence;)Landroid/app/Notification$Builder;
        const/4 v7, 1
        invoke-virtual {v5, v7}, Landroid/app/Notification$Builder;->setOngoing(Z)Landroid/app/Notification$Builder;
        invoke-virtual {v5}, Landroid/app/Notification$Builder;->build()Landroid/app/Notification;
        move-result-object v5
        const/16 v6, 0x53
        invoke-virtual {p0, v6, v5}, Landroid/app/Service;->startForeground(ILandroid/app/Notification;)V
        invoke-virtual {p0}, Lcom/carnav/camry/Cam;->stopAll()V
        const-string v9, "on"
        const/4 v8, 0
        invoke-interface {v10, v9, v8}, Landroid/content/SharedPreferences;->getInt(Ljava/lang/String;I)I
        move-result v9
        if-nez v9, :on
        invoke-virtual {p0}, Landroid/app/Service;->stopSelf()V
        const/4 v0, 2
        return v0
        :on
        invoke-virtual {p0, v10}, Lcom/carnav/camry/Cam;->begin(Landroid/content/SharedPreferences;)V
        const/4 v0, 1
        return v0
    ''')

    # one Rec per camera of the settings, all on one thread of their own
    cam.method('begin', [SP], 'V', 16, '''
        :try_s
        const-string v12, "a"
        const/4 v13, 0
        invoke-interface {p1, v12, v13}, Landroid/content/SharedPreferences;->getInt(Ljava/lang/String;I)I
        move-result v3
        const-string v12, "ms"
        const v13, 180000
        invoke-interface {p1, v12, v13}, Landroid/content/SharedPreferences;->getInt(Ljava/lang/String;I)I
        move-result v4
        const-string v12, "cap"
        const-string v13, "4294967296"
        invoke-interface {p1, v12, v13}, Landroid/content/SharedPreferences;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
        move-result-object v12
        invoke-static {v12}, Ljava/lang/Long;->parseLong(Ljava/lang/String;)J
        move-result-wide v5
        const-string v12, "ids"
        const-string v13, "0"
        invoke-interface {p1, v12, v13}, Landroid/content/SharedPreferences;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
        move-result-object v12
        const-string v13, ","
        invoke-virtual {v12, v13}, Ljava/lang/String;->split(Ljava/lang/String;)[Ljava/lang/String;
        move-result-object v9
        new-instance v0, Landroid/os/HandlerThread;
        const-string v12, "rihla-cam"
        invoke-direct {v0, v12}, Landroid/os/HandlerThread;-><init>(Ljava/lang/String;)V
        invoke-virtual {v0}, Landroid/os/HandlerThread;->start()V
        iput-object v0, p0, %(ht)s
        new-instance v8, Landroid/os/Handler;
        invoke-virtual {v0}, Landroid/os/HandlerThread;->getLooper()Landroid/os/Looper;
        move-result-object v0
        invoke-direct {v8, v0}, Landroid/os/Handler;-><init>(Landroid/os/Looper;)V
        new-instance v0, Ljava/util/ArrayList;
        invoke-direct {v0}, Ljava/util/ArrayList;-><init>()V
        iput-object v0, p0, %(recs)s
        ''' % {'ht': C('ht', 'Landroid/os/HandlerThread;'), 'recs': C('recs', 'Ljava/util/ArrayList;')}
        + '''
        invoke-static {p0}, Lcom/carnav/camry/Rec;->base(Landroid/content/Context;)Ljava/io/File;
        move-result-object v13
        new-instance v7, Ljava/io/File;
        const-string v0, "clips"
        invoke-direct {v7, v13, v0}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        array-length v11, v9
        const/4 v10, 0
        :each
        if-ge v10, v11, :all
        aget-object v0, v9, v10
        invoke-virtual {v0}, Ljava/lang/String;->trim()Ljava/lang/String;
        move-result-object v0
        invoke-static {v0}, Ljava/lang/Integer;->parseInt(Ljava/lang/String;)I
        move-result v2
        new-instance v1, Lcom/carnav/camry/Rec;
        invoke-direct {v1, p0, v2}, Lcom/carnav/camry/Rec;-><init>(Lcom/carnav/camry/Cam;I)V
        iput v3, v1, %(au)s
        iput v4, v1, %(ms)s
        iput-wide v5, v1, %(cap)s
        iput-object v7, v1, %(dir)s
        iput-object v8, v1, %(hd)s
        iget-object v0, p0, %(recs)s
        invoke-virtual {v0, v1}, Ljava/util/ArrayList;->add(Ljava/lang/Object;)Z
        invoke-virtual {v1}, Lcom/carnav/camry/Rec;->go()V
        add-int/lit8 v10, v10, 1
        goto :each
        :all
        :try_e
        return-void
        :h
        move-exception v0
        const/4 v1, -1
        invoke-virtual {v0}, Ljava/lang/Object;->toString()Ljava/lang/String;
        move-result-object v0
        invoke-virtual {p0, v1, v0}, Lcom/carnav/camry/Cam;->note(ILjava/lang/String;)V
        return-void
        .catchall {:try_s .. :try_e} :h
    ''' % {'recs': C('recs', 'Ljava/util/ArrayList;'), 'au': R('au', 'I'), 'ms': R('ms', 'I'), 'cap': R('cap', 'J'),
           'dir': R('dir', 'Ljava/io/File;'), 'hd': R('hd', 'Landroid/os/Handler;')})

    # ------------------------------------------------------------------ Boot: the unit starts
    boot = ClassDef(BOOT, 'Landroid/content/BroadcastReceiver;')
    boot.method('<init>', [], 'V', 1, '''
        invoke-direct {p0}, Landroid/content/BroadcastReceiver;-><init>()V
        return-void
    ''')
    boot.method('onReceive', ['Landroid/content/Context;', 'Landroid/content/Intent;'], 'V', 7,
                PREFS.format(o='v0', z='v1', ctx='p1') + '''
        const-string v1, "on"
        const/4 v2, 0
        invoke-interface {v0, v1, v2}, Landroid/content/SharedPreferences;->getInt(Ljava/lang/String;I)I
        move-result v1
        if-eqz v1, :no
        :try_s
        ''' + start('p1', 'v0', 'v1', 'v2', 'st') + '''
        :try_e
        :no
        return-void
        :h
        move-exception v0
        return-void
        .catchall {:try_s .. :try_e} :h
    ''')

    # ------------------------------------------------------------------ Main.cam: the page's commands
    main.method('cam', ['Ljava/lang/String;'], 'Ljava/lang/String;', 15, '''
        :try_s
        const-string v0, "list"
        invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
        move-result v0
        if-eqz v0, :not_list
        new-instance v0, Lorg/json/JSONArray;
        invoke-direct {v0}, Lorg/json/JSONArray;-><init>()V
        invoke-static {}, Landroid/hardware/Camera;->getNumberOfCameras()I
        move-result v1
        const/4 v2, 0
        :cams
        if-ge v2, v1, :camsdone
        new-instance v3, Landroid/hardware/Camera$CameraInfo;
        invoke-direct {v3}, Landroid/hardware/Camera$CameraInfo;-><init>()V
        invoke-static {v2, v3}, Landroid/hardware/Camera;->getCameraInfo(ILandroid/hardware/Camera$CameraInfo;)V
        new-instance v4, Lorg/json/JSONObject;
        invoke-direct {v4}, Lorg/json/JSONObject;-><init>()V
        const-string v5, "i"
        invoke-virtual {v4, v5, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;
        const-string v5, "f"
        iget v6, v3, Landroid/hardware/Camera$CameraInfo;->facing:I
        invoke-virtual {v4, v5, v6}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;
        invoke-virtual {v0, v4}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;
        add-int/lit8 v2, v2, 1
        goto :cams
        :camsdone
        invoke-virtual {v0}, Lorg/json/JSONArray;->toString()Ljava/lang/String;
        move-result-object v0
        return-object v0
        :not_list
        ''' + PREFS.format(o='v7', z='v8', ctx='p0') + '''
        const-string v0, "st"
        invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
        move-result v0
        if-eqz v0, :not_st
        new-instance v0, Lorg/json/JSONObject;
        invoke-interface {v7}, Landroid/content/SharedPreferences;->getAll()Ljava/util/Map;
        move-result-object v1
        invoke-direct {v0, v1}, Lorg/json/JSONObject;-><init>(Ljava/util/Map;)V
        invoke-virtual {v0}, Lorg/json/JSONObject;->toString()Ljava/lang/String;
        move-result-object v0
        return-object v0
        :not_st
        const-string v0, "perm"
        invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-eqz v0, :not_perm
        sget v0, Landroid/os/Build$VERSION;->SDK_INT:I
        const/16 v1, 23
        if-lt v0, v1, :granted
        const/4 v0, 3
        new-array v0, v0, [Ljava/lang/String;
        const-string v1, "android.permission.CAMERA"
        const/4 v2, 0
        aput-object v1, v0, v2
        const-string v1, "android.permission.WRITE_EXTERNAL_STORAGE"
        const/4 v2, 1
        aput-object v1, v0, v2
        const-string v1, "android.permission.CAMERA"
        const-string v3, "perm|a"
        invoke-virtual {p1, v3}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v3
        if-eqz v3, :noaudio
        const-string v1, "android.permission.RECORD_AUDIO"
        :noaudio
        const/4 v2, 2
        aput-object v1, v0, v2
        const/4 v2, 0
        :check
        const/4 v3, 3
        if-ge v2, v3, :granted
        aget-object v1, v0, v2
        invoke-virtual {p0, v1}, Landroid/app/Activity;->checkSelfPermission(Ljava/lang/String;)I
        move-result v3
        if-eqz v3, :next
        const-string v3, "?"
        invoke-virtual {p1, v3}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
        move-result v3
        if-nez v3, :ask_no
        const/4 v3, 4
        invoke-virtual {p0, v0, v3}, Landroid/app/Activity;->requestPermissions([Ljava/lang/String;I)V
        :ask_no
        const-string v0, "0"
        return-object v0
        :next
        add-int/lit8 v2, v2, 1
        goto :check
        :granted
        const-string v0, "1"
        return-object v0
        :not_perm
        invoke-static {p0}, Lcom/carnav/camry/Rec;->base(Landroid/content/Context;)Ljava/io/File;
        move-result-object v9
        const-string v0, "dir"
        invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
        move-result v0
        if-eqz v0, :not_dir
        invoke-virtual {v9}, Ljava/io/File;->getPath()Ljava/lang/String;
        move-result-object v0
        return-object v0
        :not_dir
        invoke-interface {v7}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;
        move-result-object v10
        const-string v0, "off"
        invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
        move-result v0
        if-eqz v0, :not_off
        const-string v0, "on"
        const/4 v1, 0
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putInt(Ljava/lang/String;I)Landroid/content/SharedPreferences$Editor;
        invoke-interface {v10}, Landroid/content/SharedPreferences$Editor;->commit()Z
        new-instance v0, Landroid/content/Intent;
        invoke-direct {v0}, Landroid/content/Intent;-><init>()V
        const-string v1, "APP_ID"
        const-string v2, "com.carnav.camry.Cam"
        invoke-virtual {v0, v1, v2}, Landroid/content/Intent;->setClassName(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;
        invoke-virtual {p0, v0}, Landroid/app/Activity;->stopService(Landroid/content/Intent;)Z
        const-string v0, "1"
        return-object v0
        :not_off
        const-string v0, "on|"
        invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-eqz v0, :not_on
        const-string v0, "[|]"
        invoke-virtual {p1, v0}, Ljava/lang/String;->split(Ljava/lang/String;)[Ljava/lang/String;
        move-result-object v11
        array-length v0, v11
        const/4 v1, 6
        if-lt v0, v1, :bad
        const-string v0, "on"
        const/4 v1, 1
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putInt(Ljava/lang/String;I)Landroid/content/SharedPreferences$Editor;
        const-string v0, "ids"
        aget-object v1, v11, v1
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
        const-string v0, "a"
        const/4 v1, 2
        aget-object v1, v11, v1
        invoke-static {v1}, Ljava/lang/Integer;->parseInt(Ljava/lang/String;)I
        move-result v1
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putInt(Ljava/lang/String;I)Landroid/content/SharedPreferences$Editor;
        const-string v0, "ms"
        const/4 v1, 3
        aget-object v1, v11, v1
        invoke-static {v1}, Ljava/lang/Integer;->parseInt(Ljava/lang/String;)I
        move-result v1
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putInt(Ljava/lang/String;I)Landroid/content/SharedPreferences$Editor;
        const-string v0, "cap"
        const/4 v1, 4
        aget-object v1, v11, v1
        invoke-static {v1}, Ljava/lang/Long;->parseLong(Ljava/lang/String;)J
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
        const-string v0, "x"
        const/4 v1, 5
        aget-object v1, v11, v1
        invoke-interface {v10, v0, v1}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;
        invoke-interface {v10}, Landroid/content/SharedPreferences$Editor;->commit()Z
        ''' + start('p0', 'v0', 'v1', 'v2', 'on') + '''
        const-string v0, "1"
        return-object v0
        :not_on
        const-string v0, "rm|"
        invoke-virtual {p1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-eqz v0, :not_rm
        const/4 v0, 3
        invoke-virtual {p1, v0}, Ljava/lang/String;->substring(I)Ljava/lang/String;
        move-result-object v1
        const-string v0, ".."
        invoke-virtual {v1, v0}, Ljava/lang/String;->contains(Ljava/lang/CharSequence;)Z
        move-result v0
        if-nez v0, :bad
        const-string v0, "clips/"
        invoke-virtual {v1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-nez v0, :rmok
        const-string v0, "saved/"
        invoke-virtual {v1, v0}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z
        move-result v0
        if-eqz v0, :bad
        :rmok
        new-instance v0, Ljava/io/File;
        invoke-direct {v0, v9, v1}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        invoke-virtual {v0}, Ljava/io/File;->delete()Z
        move-result v0
        if-eqz v0, :bad
        const-string v0, "1"
        return-object v0
        :not_rm
        const-string v0, "keep"
        invoke-virtual {v0, p1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
        move-result v0
        if-eqz v0, :bad
        new-instance v1, Ljava/io/File;
        const-string v0, "clips"
        invoke-direct {v1, v9, v0}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        new-instance v2, Ljava/io/File;
        const-string v0, "saved"
        invoke-direct {v2, v9, v0}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        invoke-virtual {v2}, Ljava/io/File;->mkdirs()Z
        invoke-virtual {v1}, Ljava/io/File;->listFiles()[Ljava/io/File;
        move-result-object v3
        if-eqz v3, :bad
        check-cast v3, [Ljava/lang/Object;
        invoke-static {v3}, Ljava/util/Arrays;->sort([Ljava/lang/Object;)V
        array-length v4, v3
        const/4 v5, 0
        add-int/lit8 v6, v4, -2
        if-gez v6, :from
        const/4 v6, 0
        :from
        if-ge v6, v4, :kept
        aget-object v0, v3, v6
        check-cast v0, Ljava/io/File;
        new-instance v11, Ljava/io/File;
        invoke-virtual {v0}, Ljava/io/File;->getName()Ljava/lang/String;
        move-result-object v12
        invoke-direct {v11, v2, v12}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V
        invoke-virtual {v0, v11}, Ljava/io/File;->renameTo(Ljava/io/File;)Z
        move-result v0
        if-eqz v0, :skip
        add-int/lit8 v5, v5, 1
        :skip
        add-int/lit8 v6, v6, 1
        goto :from
        :kept
        invoke-static {v5}, Ljava/lang/String;->valueOf(I)Ljava/lang/String;
        move-result-object v0
        return-object v0
        :bad
        const-string v0, "0"
        return-object v0
        :try_e
        :h
        move-exception v0
        new-instance v1, Ljava/lang/StringBuilder;
        invoke-direct {v1}, Ljava/lang/StringBuilder;-><init>()V
        const-string v2, "ERR "
        invoke-virtual {v1, v2}, %(app)s
        invoke-virtual {v0}, Ljava/lang/Object;->toString()Ljava/lang/String;
        move-result-object v2
        invoke-virtual {v1, v2}, %(app)s
        invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
        move-result-object v0
        return-object v0
        .catchall {:try_s .. :try_e} :h
    '''.replace('APP_ID', app_id) % {'app': APPEND_S})

    return [rec, cam, boot]
