package com.spoonersystems.androidbeta;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import com.google.protobuf.DescriptorProtos.FileDescriptorProto;
import com.google.protobuf.DescriptorProtos.FileDescriptorSet;
import com.google.protobuf.Descriptors;
import com.google.protobuf.DynamicMessage;
import com.google.protobuf.util.JsonFormat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import io.grpc.CallOptions;
import io.grpc.ClientCall;
import io.grpc.ManagedChannel;
import io.grpc.Metadata;
import io.grpc.MethodDescriptor;
import io.grpc.Status;
import io.grpc.okhttp.OkHttpChannelBuilder;
import io.grpc.protobuf.ProtoUtils;
import io.grpc.stub.ClientCalls;
import io.grpc.stub.MetadataUtils;
import io.grpc.stub.StreamObserver;

/** The Android client connects straight to Star Citizen's official game telemetry service. */
public final class DirectTelemetryClient implements AutoCloseable {
    public interface Listener {
        void onFrame(String json);
        void onStatus(String status);
    }

    public interface ResultCallback { void onResult(String json); }

    private static final String PACKAGE = "sc/game/telemetry/v1/";
    private static final JsonFormat.Printer JSON = JsonFormat.printer()
            .preservingProtoFieldNames().omittingInsignificantWhitespace();
    private static final long WATCHDOG_MS = 8_000;
    private static final long FRESH_MS = 5_000;
    private static final long ACTION_INTERVAL_MS = 250;
    private static final long FRAME_INTERVAL_MS = 67;
    private static final long ACTION_CACHE_MS = 5_000;

    private final Context context;
    private final String host;
    private final int port;
    private final String passphrase;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private final AtomicBoolean started = new AtomicBoolean();

    private volatile boolean closed;
    private ManagedChannel channel;
    private Descriptors.ServiceDescriptor service;
    private ClientCall<DynamicMessage, DynamicMessage> stream;
    private final Map<String, GameAction> advertised = new LinkedHashMap<>();
    private final List<ResultCallback> actionListWaiters = new ArrayList<>();
    private long actionsListedAt = -ACTION_CACHE_MS;
    private boolean listingActions;
    private DynamicMessage pendingFrame;
    private ScheduledFuture<?> frameDelivery;
    private long lastDeliveryAt;
    private long lastFrameAt;
    private long lastSequence;
    private long streamOpenedAt;
    private long lastActionAt = -ACTION_INTERVAL_MS;
    private boolean actionPending;
    private boolean streamHasFrame;
    private int retry;
    private String status;

    public DirectTelemetryClient(Context context, String host, int port, String passphrase, Listener listener) {
        if (!privateAddress(host) || port < 1 || port > 65535 || passphrase == null
                || !passphrase.matches("[ -~]{1,128}")) {
            throw new IllegalArgumentException("Enter a private gaming PC IPv4 address, port, and game passphrase.");
        }
        this.context = context.getApplicationContext();
        this.host = host;
        this.port = port;
        this.passphrase = passphrase;
        this.listener = listener;
    }

    private static boolean privateAddress(String address) {
        if (address == null || !address.matches("(?:0|[1-9][0-9]{0,2})(?:\\.(?:0|[1-9][0-9]{0,2})){3}")) return false;
        String[] parts = address.split("\\.");
        for (String part : parts) if (Integer.parseInt(part) > 255) return false;
        int first = Integer.parseInt(parts[0]);
        int second = Integer.parseInt(parts[1]);
        return first == 10 || first == 192 && second == 168 || first == 172 && second >= 16 && second <= 31;
    }

    public void start() {
        if (!started.compareAndSet(false, true)) return;
        enqueue(() -> {
            publishStatus("connecting");
            try {
                service = loadService();
                Metadata headers = new Metadata();
                headers.put(Metadata.Key.of("authorization", Metadata.ASCII_STRING_MARSHALLER), "Bearer " + passphrase);
                channel = OkHttpChannelBuilder.forAddress(host, port).usePlaintext()
                        .proxyDetector(target -> null).disableRetry().maxInboundMessageSize(2 * 1024 * 1024)
                        .intercept(MetadataUtils.newAttachHeadersInterceptor(headers)).build();
                openStream();
                worker.scheduleAtFixedRate(this::checkStream, 1, 1, TimeUnit.SECONDS);
            } catch (IOException | Descriptors.DescriptorValidationException | RuntimeException failure) {
                publishStatus("unsupported");
            }
        });
    }

    private Descriptors.ServiceDescriptor loadService() throws IOException, Descriptors.DescriptorValidationException {
        Map<String, FileDescriptorProto> files = new HashMap<>();
        try (InputStream input = context.getAssets().open("telemetry_schema.bin")) {
            for (FileDescriptorProto file : FileDescriptorSet.parseFrom(input).getFileList()) files.put(file.getName(), file);
        }
        FileDescriptorProto types = files.get(PACKAGE + "types.proto");
        FileDescriptorProto api = files.get(PACKAGE + "api.proto");
        if (types == null || api == null) throw new IOException("Missing game telemetry descriptors");
        Descriptors.FileDescriptor typesDescriptor = Descriptors.FileDescriptor.buildFrom(types, new Descriptors.FileDescriptor[0]);
        Descriptors.FileDescriptor apiDescriptor = Descriptors.FileDescriptor.buildFrom(api, new Descriptors.FileDescriptor[]{typesDescriptor});
        Descriptors.ServiceDescriptor descriptor = apiDescriptor.findServiceByName("GameTelemetryService");
        if (descriptor == null || descriptor.findMethodByName("TelemetryStream") == null
                || descriptor.findMethodByName("ListTriggerableActions") == null
                || descriptor.findMethodByName("TriggerGameAction") == null) throw new IOException("Incomplete game telemetry schema");
        return descriptor;
    }

    private MethodDescriptor<DynamicMessage, DynamicMessage> rpc(Descriptors.MethodDescriptor method) {
        return MethodDescriptor.<DynamicMessage, DynamicMessage>newBuilder()
                .setType(method.isServerStreaming() ? MethodDescriptor.MethodType.SERVER_STREAMING : MethodDescriptor.MethodType.UNARY)
                .setFullMethodName(MethodDescriptor.generateFullMethodName(service.getFullName(), method.getName()))
                .setRequestMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(method.getInputType())))
                .setResponseMarshaller(ProtoUtils.marshaller(DynamicMessage.getDefaultInstance(method.getOutputType())))
                .build();
    }

    private void openStream() {
        if (closed) return;
        Descriptors.MethodDescriptor method = service.findMethodByName("TelemetryStream");
        ClientCall<DynamicMessage, DynamicMessage> call = channel.newCall(rpc(method), CallOptions.DEFAULT.withExecutor(worker));
        stream = call;
        streamOpenedAt = SystemClock.elapsedRealtime();
        streamHasFrame = false;
        publishStatus("connecting");
        ClientCalls.asyncServerStreamingCall(call, DynamicMessage.getDefaultInstance(method.getInputType()), new StreamObserver<DynamicMessage>() {
            @Override public void onNext(DynamicMessage value) {
                if (closed || stream != call) return;
                DynamicMessage header = messageField(value, "header");
                if (header == null) return;
                long sequence = (Long) field(header, "sequence");
                if (streamHasFrame && sequence == lastSequence) return;
                lastSequence = sequence;
                lastFrameAt = SystemClock.elapsedRealtime();
                retry = 0;
                boolean first = !streamHasFrame;
                streamHasFrame = true;
                publishStatus("live");
                queueFrame(value, first);
            }
            @Override public void onError(Throwable failure) { stopStream(call, Status.fromThrowable(failure)); }
            @Override public void onCompleted() { stopStream(call, Status.UNAVAILABLE); }
        });
    }

    private void queueFrame(DynamicMessage value, boolean first) {
        pendingFrame = value;
        long wait = FRAME_INTERVAL_MS - (lastFrameAt - lastDeliveryAt);
        DynamicMessage events = messageField(value, "events");
        DynamicMessage actor = messageField(messageField(value, "actor"), "state");
        DynamicMessage contract = messageField(actor, "tracked_contract");
        // Keep event and contract-detail frames even if several snapshots arrive before the next paint.
        if (first || wait <= 0 || events != null && !events.getAllFields().isEmpty()
                || messageField(contract, "details") != null) {
            if (frameDelivery != null) frameDelivery.cancel(false);
            deliverFrame();
        } else if (frameDelivery == null) {
            frameDelivery = worker.schedule(this::deliverFrame, wait, TimeUnit.MILLISECONDS);
        }
    }

    private void deliverFrame() {
        frameDelivery = null;
        DynamicMessage value = pendingFrame;
        pendingFrame = null;
        if (closed || stream == null || value == null) return;
        try {
            String frame = JSON.print(value);
            lastDeliveryAt = SystemClock.elapsedRealtime();
            main.post(() -> { if (!closed) listener.onFrame(frame); });
        } catch (IOException incompatible) {
            ClientCall<DynamicMessage, DynamicMessage> invalid = stream;
            stopStream(invalid, Status.UNIMPLEMENTED);
            invalid.cancel("Invalid telemetry frame", null);
        }
    }

    private void checkStream() {
        if (stream == null || closed) return;
        long last = streamHasFrame ? lastFrameAt : streamOpenedAt;
        if (SystemClock.elapsedRealtime() - last >= WATCHDOG_MS) {
            ClientCall<DynamicMessage, DynamicMessage> expired = stream;
            stopStream(expired, Status.UNAVAILABLE);
            expired.cancel("No recent telemetry", null);
        }
    }

    private void stopStream(ClientCall<DynamicMessage, DynamicMessage> call, Status result) {
        if (closed || stream != call) return;
        stream = null;
        streamHasFrame = false;
        if (frameDelivery != null) frameDelivery.cancel(false);
        frameDelivery = null;
        pendingFrame = null;
        advertised.clear();
        actionsListedAt = -ACTION_CACHE_MS;
        finishActionList("NO_GAME");
        switch (result.getCode()) {
            case UNAUTHENTICATED:
            case PERMISSION_DENIED:
                publishStatus("authentication");
                return;
            case UNIMPLEMENTED:
                publishStatus("unsupported");
                return;
            default:
                publishStatus("unavailable");
                worker.schedule(this::openStream, Math.min(8_000, 500L << Math.min(retry++, 4)), TimeUnit.MILLISECONDS);
        }
    }

    private boolean fresh() {
        return streamHasFrame && SystemClock.elapsedRealtime() - lastFrameAt < FRESH_MS;
    }

    public void listActions(ResultCallback callback) { enqueue(() -> refreshActions(callback)); }

    private void refreshActions(ResultCallback callback) {
        ClientCall<DynamicMessage, DynamicMessage> source = stream;
        if (!fresh()) { complete(callback, capabilities("NO_GAME", java.util.Collections.emptyMap())); return; }
        if (SystemClock.elapsedRealtime() - actionsListedAt < ACTION_CACHE_MS) {
            complete(callback, capabilities("OK", advertised));
            return;
        }
        actionListWaiters.add(callback);
        if (listingActions) return;
        listingActions = true;
        Descriptors.MethodDescriptor method = service.findMethodByName("ListTriggerableActions");
        DynamicMessage request = DynamicMessage.getDefaultInstance(method.getInputType());
        unary(method, request, value -> {
            if (stream != source || closed) return;
            advertised.clear();
            if (!fresh()) { finishActionList("NO_GAME"); return; }
            if (value == null) {
                finishActionList("SERVICE_UNAVAILABLE");
                return;
            }
            Descriptors.FieldDescriptor actions = method.getOutputType().findFieldByName("actions");
            for (int i = 0; i < value.getRepeatedFieldCount(actions); i++) {
                DynamicMessage action = (DynamicMessage) value.getRepeatedField(actions, i);
                String id = (String) field(action, "action_name");
                if (!id.isEmpty()) advertised.put(id, new GameAction((String) field(action, "category"),
                        Boolean.TRUE.equals(field(action, "holdable"))));
            }
            actionsListedAt = SystemClock.elapsedRealtime();
            finishActionList("OK");
        });
    }

    private void finishActionList(String status) {
        listingActions = false;
        if (actionListWaiters.isEmpty()) return;
        String result = capabilities(status, advertised);
        actionListWaiters.forEach(callback -> complete(callback, result));
        actionListWaiters.clear();
    }

    public void triggerAction(String action, int holdMs, ResultCallback callback) {
        enqueue(() -> {
            if (!fresh()) { complete(callback, result("NO_GAME", "")); return; }
            GameAction available = advertised.get(action);
            if (available == null) { complete(callback, result("NOT_LISTED", "")); return; }
            if (holdMs < 0 || holdMs > 10000 || holdMs != 0 && !available.holdable) {
                complete(callback, result("HOLD_NOT_ALLOWED", "")); return;
            }
            long now = SystemClock.elapsedRealtime();
            if (actionPending || now - lastActionAt < ACTION_INTERVAL_MS) { complete(callback, result("RATE_LIMITED", "")); return; }
            actionPending = true;
            lastActionAt = now;
            Descriptors.MethodDescriptor method = service.findMethodByName("TriggerGameAction");
            DynamicMessage.Builder request = DynamicMessage.newBuilder(method.getInputType());
            request.setField(method.getInputType().findFieldByName("action_name"), action);
            if (holdMs > 0) request.setField(method.getInputType().findFieldByName("hold_ms"), holdMs);
            unary(method, request.build(), response -> {
                actionPending = false;
                if (response == null) { complete(callback, result("SERVICE_UNAVAILABLE", "")); return; }
                String outcome = ((Descriptors.EnumValueDescriptor) field(response, "status")).getName()
                        .replaceFirst("^TRIGGER_GAME_ACTION_STATUS_", "");
                complete(callback, result(outcome, (String) field(response, "message")));
            });
        });
    }

    private interface Reply { void accept(DynamicMessage response); }

    private void unary(Descriptors.MethodDescriptor method, DynamicMessage value, Reply reply) {
        ClientCall<DynamicMessage, DynamicMessage> call = channel.newCall(rpc(method),
                CallOptions.DEFAULT.withExecutor(worker).withDeadlineAfter(4, TimeUnit.SECONDS));
        ClientCalls.asyncUnaryCall(call, value, new StreamObserver<DynamicMessage>() {
            private DynamicMessage response;
            @Override public void onNext(DynamicMessage data) { response = data; }
            @Override public void onError(Throwable failure) { reply.accept(null); }
            @Override public void onCompleted() { reply.accept(response); }
        });
    }

    private static Object field(DynamicMessage value, String name) {
        return value.getField(value.getDescriptorForType().findFieldByName(name));
    }

    private static DynamicMessage messageField(DynamicMessage value, String name) {
        if (value == null) return null;
        Descriptors.FieldDescriptor field = value.getDescriptorForType().findFieldByName(name);
        return field != null && value.hasField(field) ? (DynamicMessage) value.getField(field) : null;
    }

    private static final class GameAction {
        final String category;
        final boolean holdable;

        GameAction(String category, boolean holdable) {
            this.category = category;
            this.holdable = holdable;
        }
    }

    private static String capabilities(String status, Map<String, GameAction> available) {
        JSONArray availableActions = new JSONArray();
        JSONArray holdable = new JSONArray();
        JSONArray entries = new JSONArray();
        available.forEach((action, details) -> {
            availableActions.put(action);
            if (details.holdable) holdable.put(action);
            try { entries.put(new JSONObject().put("id", action).put("category", details.category).put("holdable", details.holdable)); }
            catch (JSONException impossible) { throw new AssertionError(impossible); }
        });
        return json(basicResult(status), "game", availableActions, "holdable", holdable, "actions", entries);
    }

    private static JSONObject basicResult(String status) {
        JSONObject result = new JSONObject();
        try { return result.put("ok", "OK".equals(status)).put("status", status); }
        catch (JSONException impossible) { throw new AssertionError(impossible); }
    }

    private static String json(JSONObject base, Object... fields) {
        try {
            for (int i = 0; i < fields.length; i += 2) base.put((String) fields[i], fields[i + 1]);
            return base.toString();
        } catch (JSONException impossible) { throw new AssertionError(impossible); }
    }

    private static String result(String status, String message) { return json(basicResult(status), "message", message); }

    private void publishStatus(String next) {
        if (next.equals(status)) return;
        status = next;
        main.post(() -> { if (!closed) listener.onStatus(next); });
    }

    private void complete(ResultCallback callback, String data) {
        if (callback != null) main.post(() -> { if (!closed) callback.onResult(data); });
    }

    private void enqueue(Runnable task) {
        if (closed) return;
        try { worker.execute(() -> { if (!closed) task.run(); }); }
        catch (RejectedExecutionException stopped) { if (!closed) throw stopped; }
    }

    @Override public synchronized void close() {
        if (closed) return;
        closed = true;
        worker.execute(() -> {
            if (channel != null) channel.shutdownNow();
            worker.shutdownNow();
        });
    }
}
