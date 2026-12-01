import { z } from 'zod';
import { CanopySchema, MaterialIdSchema, TreeSchema } from './scenario';

/** The editable part of a scenario. Buildings only expose height and setback. */
export const DesignSchema = z.object({
  id: z.string().min(1),
  trees: z.array(TreeSchema),
  canopies: z.array(CanopySchema),
  surfaces: z.array(z.object({ id: z.string(), material: MaterialIdSchema })),
  buildings: z.array(z.object({ id: z.string(), height: z.number().finite(), setback: z.number().finite() })),
  /** Objects the human has locked: aiEditable = false. AI suggestions may never target them. */
  protectedIds: z.array(z.string()).default([]),
});
export type Design = z.infer<typeof DesignSchema>;

const TreePatch = TreeSchema.pick({ x: true, z: true, canopyDiameter: true, density: true })
  .partial()
  .strict();
const CanopyPatch = CanopySchema.pick({
  x: true,
  z: true,
  width: true,
  depth: true,
  rotationDeg: true,
  height: true,
  transmittance: true,
})
  .partial()
  .strict();

/**
 * Every possible edit. The UI, the undo stack, the event log, and AI suggestions all speak this
 * vocabulary, so nothing can change the design outside it.
 */
export const DesignActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('add_tree'), tree: TreeSchema.strict() }).strict(),
  z.object({ type: z.literal('update_tree'), id: z.string(), patch: TreePatch }).strict(),
  z.object({ type: z.literal('remove_tree'), id: z.string() }).strict(),
  z.object({ type: z.literal('add_canopy'), canopy: CanopySchema.strict() }).strict(),
  z.object({ type: z.literal('update_canopy'), id: z.string(), patch: CanopyPatch }).strict(),
  z.object({ type: z.literal('remove_canopy'), id: z.string() }).strict(),
  z.object({ type: z.literal('set_material'), surfaceId: z.string(), material: MaterialIdSchema }).strict(),
  z
    .object({
      type: z.literal('update_building'),
      id: z.string(),
      patch: z.object({ height: z.number().finite(), setback: z.number().finite() }).partial().strict(),
    })
    .strict(),
]);
export type DesignAction = z.infer<typeof DesignActionSchema>;
export type DesignActionType = DesignAction['type'];
