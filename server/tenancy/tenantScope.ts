import { AsyncLocalStorage } from "node:async_hooks";
import mongoose, { Schema, Types } from "mongoose";

interface TenantContext {
  institutionId: Types.ObjectId;
}

const tenantStorage = new AsyncLocalStorage<TenantContext>();

const queryOperations = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "deleteOne",
  "deleteMany",
  "replaceOne",
  "count",
  "countDocuments",
  "distinct",
] as const;

const writeOperations = new Set([
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "deleteOne",
  "deleteMany",
  "replaceOne",
]);

export function runWithInstitutionScope<T>(
  institutionId: string | Types.ObjectId,
  callback: () => T
): T {
  const normalizedId =
    institutionId instanceof Types.ObjectId
      ? institutionId
      : new Types.ObjectId(institutionId);

  return tenantStorage.run({ institutionId: normalizedId }, callback);
}

export function getCurrentInstitutionId(): Types.ObjectId | undefined {
  return tenantStorage.getStore()?.institutionId;
}

function assertSameInstitution(value: unknown, institutionId: Types.ObjectId) {
  if (value && String(value) !== String(institutionId)) {
    throw new Error("A record cannot be moved between institutions.");
  }
}

function scopeLookup(stage: any, institutionId: Types.ObjectId) {
  const lookup = stage?.$lookup;
  if (!lookup || typeof lookup !== "object") return;

  if (Array.isArray(lookup.pipeline)) {
    lookup.pipeline = [
      { $match: { institutionId } },
      ...scopePipeline(lookup.pipeline, institutionId),
    ];
    return;
  }

  if (lookup.localField && lookup.foreignField) {
    const localField = lookup.localField;
    const foreignField = lookup.foreignField;
    const currentLet = lookup.let || {};
    const variable = "__tenantScopeLocalValue";
    stage.$lookup = {
      from: lookup.from,
      as: lookup.as,
      let: { ...currentLet, [variable]: "$" + localField },
      pipeline: [
        { $match: { institutionId } },
        { $match: { $expr: { $eq: ["$" + foreignField, "$$" + variable] } } },
      ],
    };
  }
}

function scopePipeline(pipeline: any[], institutionId: Types.ObjectId): any[] {
  for (const stage of pipeline) {
    scopeLookup(stage, institutionId);

    if (stage?.$unionWith && typeof stage.$unionWith === "object") {
      stage.$unionWith.pipeline = [
        { $match: { institutionId } },
        ...scopePipeline(stage.$unionWith.pipeline || [], institutionId),
      ];
    }

    if (stage?.$graphLookup) {
      stage.$graphLookup.restrictSearchWithMatch = {
        ...(stage.$graphLookup.restrictSearchWithMatch || {}),
        institutionId,
      };
    }

    if (stage?.$facet) {
      for (const [name, subPipeline] of Object.entries(stage.$facet)) {
        if (Array.isArray(subPipeline)) {
          stage.$facet[name] = scopePipeline(subPipeline, institutionId);
        }
      }
    }
  }

  return pipeline;
}

export function tenantScopePlugin(schema: Schema) {
  if (schema.options.collection === "institutions") return;

  schema.add({
    institutionId: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
      index: true,
      immutable: true,
    },
  });

  schema.pre("validate", function (this: any) {
    const institutionId = getCurrentInstitutionId();
    if (institutionId) {
      if (!this.institutionId) this.institutionId = institutionId;
      assertSameInstitution(this.institutionId, institutionId);
    }
  });

  schema.pre("insertMany", function (next: (error?: Error) => void, docs: any[]) {
    const institutionId = getCurrentInstitutionId();
    try {
      for (const document of docs) {
        if (institutionId) {
          if (!document.institutionId) document.institutionId = institutionId;
          assertSameInstitution(document.institutionId, institutionId);
        }
        if (!document.institutionId) {
          throw new Error("Institution context is required to create records.");
        }
      }
      next();
    } catch (error) {
      next(error as Error);
    }
  });

  for (const operation of queryOperations) {
    schema.pre(operation as any, function (this: any) {
      const institutionId = getCurrentInstitutionId();
      if (!institutionId) {
        if (writeOperations.has(operation)) {
          throw new Error("Institution context is required for data changes.");
        }
        return;
      }

      this.setQuery({
        $and: [this.getFilter() || {}, { institutionId }],
      });

      if (!writeOperations.has(operation)) return;

      const update = this.getUpdate();
      if (!update) return;
      if (Array.isArray(update)) {
        throw new Error("Update pipelines are not allowed for institution data.");
      }

      if (operation === "replaceOne" || operation === "findOneAndReplace") {
        assertSameInstitution(update.institutionId, institutionId);
        update.institutionId = institutionId;
        this.setUpdate(update);
        return;
      }

      assertSameInstitution(update.institutionId, institutionId);
      assertSameInstitution(update.$set?.institutionId, institutionId);
      assertSameInstitution(update.$setOnInsert?.institutionId, institutionId);
      if (
        update.$unset?.institutionId !== undefined ||
        update.$rename?.institutionId !== undefined ||
        Object.values(update.$rename || {}).includes("institutionId")
      ) {
        throw new Error("Institution ownership cannot be changed.");
      }
      if (update.institutionId) delete update.institutionId;

      if (this.getOptions().upsert) {
        update.$setOnInsert = {
          ...(update.$setOnInsert || {}),
          institutionId,
        };
      }
      this.setUpdate(update);
    });
  }

  schema.pre("estimatedDocumentCount", function () {
    throw new Error(
      "estimatedDocumentCount cannot be used for institution-scoped data; use countDocuments."
    );
  });

  schema.pre("aggregate", function (this: any) {
    const institutionId = getCurrentInstitutionId();
    if (!institutionId) {
      throw new Error("Institution context is required for data aggregation.");
    }

    const pipeline = this.pipeline();
    const tenantMatch = { $match: { institutionId } };
    if (pipeline[0]?.$geoNear) {
      pipeline[0].$geoNear.query = {
        ...(pipeline[0].$geoNear.query || {}),
        institutionId,
      };
      scopePipeline(pipeline, institutionId);
      return;
    }

    pipeline.unshift(tenantMatch);
    scopePipeline(pipeline, institutionId);
  });
}

mongoose.plugin(tenantScopePlugin);
