import {
  BaseCheckpointSaver,
  WRITES_IDX_MAP,
  copyCheckpoint,
  getCheckpointId,
  maxChannelVersion,
  TASKS,
} from '@langchain/langgraph-checkpoint';
import { WorkflowCheckpoint, WorkflowWrite } from '../models/WorkflowCheckpoint.js';

const toBuffer = (data) => {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === 'string') return Buffer.from(data, 'utf8');
  return Buffer.from(JSON.stringify(data), 'utf8');
};

const toUint8Array = (buf) => {
  if (Buffer.isBuffer(buf)) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf instanceof Uint8Array) return buf;

  // Mongoose may return BSON Binary values from lean() queries instead of a
  // native Buffer. Pass the underlying bytes to LangGraph's serializer.
  if (buf && typeof buf.value === 'function') {
    const value = buf.value();
    if (Buffer.isBuffer(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof Uint8Array) return value;
  }
  if (buf?.buffer instanceof ArrayBuffer) return new Uint8Array(buf.buffer);
  if (buf?.buffer instanceof Uint8Array) return buf.buffer;
  if (Array.isArray(buf)) return Uint8Array.from(buf);
  throw new TypeError('Checkpoint data is not a byte sequence');
};

/**
 * Durable LangGraph checkpointer backed by MongoDB (via Mongoose).
 */
export class MongoCheckpointer extends BaseCheckpointSaver {
  constructor(serde, models = { WorkflowCheckpoint, WorkflowWrite }) {
    super(serde);
    this.CheckpointModel = models.WorkflowCheckpoint;
    this.WriteModel = models.WorkflowWrite;
  }

  async _migratePendingSends(mutableCheckpoint, threadId, checkpointNs, parentCheckpointId) {
    const writes = await this.WriteModel.find({
      threadId,
      checkpointNs,
      checkpointId: parentCheckpointId,
      channel: TASKS,
    }).lean();

    const pendingSends = await Promise.all(
      writes.map((w) => this.serde.loadsTyped(w.valueType, toUint8Array(w.valueData)))
    );

    mutableCheckpoint.channel_values ??= {};
    mutableCheckpoint.channel_values[TASKS] = pendingSends;
    mutableCheckpoint.channel_versions ??= {};
    mutableCheckpoint.channel_versions[TASKS] =
      Object.keys(mutableCheckpoint.channel_versions).length > 0
        ? maxChannelVersion(...Object.values(mutableCheckpoint.channel_versions))
        : this.getNextVersion(undefined);
  }

  async _buildTuple(doc, requestedConfig) {
    const { threadId, checkpointNs, checkpointId, parentCheckpointId } = doc;
    const deserializedCheckpoint = await this.serde.loadsTyped(
      doc.checkpointType,
      toUint8Array(doc.checkpointData)
    );

    if (deserializedCheckpoint.v < 4 && parentCheckpointId) {
      await this._migratePendingSends(deserializedCheckpoint, threadId, checkpointNs, parentCheckpointId);
    }

    const writeDocs = await this.WriteModel.find({
      threadId,
      checkpointNs,
      checkpointId,
    })
      .sort({ idx: 1 })
      .lean();

    const pendingWrites = await Promise.all(
      writeDocs.map(async (w) => [
        w.taskId,
        w.channel,
        await this.serde.loadsTyped(w.valueType, toUint8Array(w.valueData)),
      ])
    );

    const metadata = await this.serde.loadsTyped(
      doc.metadataType,
      toUint8Array(doc.metadataData)
    );

    const tuple = {
      config: requestedConfig ?? {
        configurable: {
          thread_id: threadId,
          checkpoint_ns: checkpointNs,
          checkpoint_id: checkpointId,
        },
      },
      checkpoint: deserializedCheckpoint,
      metadata,
      pendingWrites,
    };

    if (parentCheckpointId) {
      tuple.parentConfig = {
        configurable: {
          thread_id: threadId,
          checkpoint_ns: checkpointNs,
          checkpoint_id: parentCheckpointId,
        },
      };
    }

    return tuple;
  }

  async getTuple(config) {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const checkpointId = getCheckpointId(config);

    if (!threadId) return undefined;

    if (checkpointId) {
      const doc = await this.CheckpointModel.findOne({
        threadId,
        checkpointNs,
        checkpointId,
      }).lean();
      if (!doc) return undefined;
      return this._buildTuple(doc, config);
    }

    const doc = await this.CheckpointModel.findOne({
      threadId,
      checkpointNs,
    })
      .sort({ checkpointId: -1 })
      .lean();

    if (!doc) return undefined;
    return this._buildTuple(doc);
  }

  async *list(config, options) {
    const { before, limit, filter } = options ?? {};
    const query = {};

    if (config.configurable?.thread_id !== undefined) {
      query.threadId = config.configurable.thread_id;
    }
    if (config.configurable?.checkpoint_ns !== undefined) {
      query.checkpointNs = config.configurable.checkpoint_ns;
    }
    if (config.configurable?.checkpoint_id) {
      query.checkpointId = config.configurable.checkpoint_id;
    }
    if (before?.configurable?.checkpoint_id) {
      query.checkpointId = {
        ...(typeof query.checkpointId === 'object' ? query.checkpointId : {}),
        $lt: before.configurable.checkpoint_id,
      };
    }

    const cursor = this.CheckpointModel.find(query)
      .sort({ checkpointId: -1 })
      .lean();

    const docs = await cursor;
    let remaining = limit;

    for (const doc of docs) {
      const metadata = await this.serde.loadsTyped(
        doc.metadataType,
        toUint8Array(doc.metadataData)
      );

      if (
        filter &&
        !Object.entries(filter).every(([key, value]) => metadata?.[key] === value)
      ) {
        continue;
      }

      if (remaining !== undefined) {
        if (remaining <= 0) break;
        remaining -= 1;
      }

      yield await this._buildTuple(doc);
    }
  }

  async put(config, checkpoint, metadata) {
    const preparedCheckpoint = copyCheckpoint(checkpoint);
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';

    if (threadId === undefined) {
      throw new Error('Failed to put checkpoint: configurable.thread_id is required.');
    }

    const [
      [checkpointType, serializedCheckpoint],
      [metadataType, serializedMetadata],
    ] = await Promise.all([
      this.serde.dumpsTyped(preparedCheckpoint),
      this.serde.dumpsTyped(metadata),
    ]);

    await this.CheckpointModel.findOneAndUpdate(
      { threadId, checkpointNs, checkpointId: checkpoint.id },
      {
        $set: {
          parentCheckpointId: config.configurable?.checkpoint_id || null,
          checkpointType,
          checkpointData: toBuffer(serializedCheckpoint),
          metadataType,
          metadataData: toBuffer(serializedMetadata),
          metadata: metadata ?? {},
        },
      },
      { upsert: true, new: true }
    );

    return {
      configurable: {
        thread_id: threadId,
        checkpoint_ns: checkpointNs,
        checkpoint_id: checkpoint.id,
      },
    };
  }

  async putWrites(config, writes, taskId) {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const checkpointId = config.configurable?.checkpoint_id;

    if (threadId === undefined) {
      throw new Error('Failed to put writes: configurable.thread_id is required.');
    }
    if (checkpointId === undefined) {
      throw new Error('Failed to put writes: configurable.checkpoint_id is required.');
    }

    await Promise.all(
      writes.map(async ([channel, value], idx) => {
        const [valueType, serializedValue] = await this.serde.dumpsTyped(value);
        const mappedIdx = WRITES_IDX_MAP[channel] ?? idx;
        const filter = { threadId, checkpointNs, checkpointId, taskId, idx: mappedIdx };

        if (mappedIdx >= 0) {
          await this.WriteModel.updateOne(
            filter,
            {
              $setOnInsert: {
                channel,
                valueType,
                valueData: toBuffer(serializedValue),
              },
            },
            { upsert: true }
          );
        } else {
          await this.WriteModel.findOneAndUpdate(
            filter,
            {
              $set: {
                channel,
                valueType,
                valueData: toBuffer(serializedValue),
              },
            },
            { upsert: true }
          );
        }
      })
    );
  }

  async deleteThread(threadId) {
    await Promise.all([
      this.CheckpointModel.deleteMany({ threadId }),
      this.WriteModel.deleteMany({ threadId }),
    ]);
  }
}

export default MongoCheckpointer;
