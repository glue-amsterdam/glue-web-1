"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import {
  createAddon,
  deleteAddon,
  updateAddon,
} from "@/app/actions/addons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AdminImagePreview } from "@/components/admin/admin-image-preview";
import {
  createUploadProgressHandler,
  type UploadState,
} from "@/components/image-upload-overlay";
import { config } from "@/config";
import { toMediaKey, toMediaUrl } from "@/lib/media/media-url";
import type { ParticipationAddon } from "@/schemas/paymentSchemas";
import { deleteImage, uploadImage } from "@/utils/supabase/storage/client";

type AddonsManagerProps = {
  initialAddons: ParticipationAddon[];
  planCurrency: string;
};

type AddonDraft = {
  label: string;
  description: string;
  priceInput: string;
  maxQuantityInput: string;
  is_enabled: boolean;
  image_url: string | null;
};

const emptyDraft = (): AddonDraft => ({
  label: "",
  description: "",
  priceInput: "",
  maxQuantityInput: "",
  is_enabled: true,
  image_url: null,
});

const isStoredMediaUrl = (value: string | null | undefined): boolean => {
  if (!value) return false;
  if (value.startsWith("blob:") || value.startsWith("data:")) return false;
  if (value.startsWith("/")) return false;
  return true;
};

const formatPrice = (currency: string, amount: number) =>
  `${currency} ${amount.toFixed(2)}`;

export const AddonsManager = ({
  initialAddons,
  planCurrency,
}: AddonsManagerProps) => {
  const [addons, setAddons] = useState(initialAddons);
  const [draft, setDraft] = useState(emptyDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [uploadState, setUploadState] = useState<UploadState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleUploadProgress = createUploadProgressHandler(setUploadState);

  const editingAddon = editingId
    ? addons.find((addon) => addon.id === editingId)
    : null;
  const previousImageKey = editingAddon?.image_url ?? null;
  const displayPreview =
    previewUrl ||
    (draft.image_url ? toMediaUrl(draft.image_url) ?? "" : "");
  const isBusy = uploadState !== null;

  const handleResetDraft = () => {
    setDraft(emptyDraft());
    setEditingId(null);
    setPendingFile(null);
    setPreviewUrl("");
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCloseDialog = () => {
    if (isBusy) return;
    setIsDialogOpen(false);
    handleResetDraft();
  };

  const handleOpenCreate = () => {
    handleResetDraft();
    setIsDialogOpen(true);
  };

  const handleEdit = (addon: ParticipationAddon) => {
    setEditingId(addon.id);
    setDraft({
      label: addon.label,
      description: addon.description,
      priceInput: String(addon.price),
      maxQuantityInput:
        addon.max_quantity == null ? "" : String(addon.max_quantity),
      is_enabled: addon.is_enabled,
      image_url: addon.image_url ?? null,
    });
    setPendingFile(null);
    setPreviewUrl("");
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setIsDialogOpen(true);
  };

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPendingFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearImage = () => {
    setPendingFile(null);
    setPreviewUrl("");
    setDraft((current) => ({ ...current, image_url: null }));
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSave = async () => {
    setError(null);
    const parsedPrice = Number(draft.priceInput.trim());
    if (draft.priceInput.trim() === "" || Number.isNaN(parsedPrice)) {
      setError("Price is required");
      return;
    }
    if (parsedPrice < 0) {
      setError("Price cannot be negative");
      return;
    }
    if (!draft.label.trim()) {
      setError("Name is required");
      return;
    }
    const maxQuantityText = draft.maxQuantityInput.trim();
    let maxQuantity: number | null = null;
    if (maxQuantityText !== "") {
      maxQuantity = Number(maxQuantityText);
      if (!Number.isInteger(maxQuantity) || maxQuantity < 1) {
        setError("Max per participant must be a whole number of 1 or more");
        return;
      }
    }

    let uploadedKey: string | null = null;

    try {
      let nextImageUrl = draft.image_url ?? null;

      if (pendingFile) {
        setUploadState({ stage: "compressing", progress: 5 });
        const { key, error: uploadError } = await uploadImage({
          file: pendingFile,
          bucket: config.bucketName,
          folder: "participation-addons",
          onProgress: handleUploadProgress,
        });
        if (uploadError || !key) {
          throw new Error(uploadError || "Failed to upload image");
        }
        uploadedKey = key;
        nextImageUrl = key;
      }

      setUploadState({ stage: "saving", progress: 96 });

      const payload = {
        label: draft.label.trim(),
        description: draft.description,
        price: parsedPrice,
        currency: planCurrency,
        is_enabled: draft.is_enabled,
        max_quantity: maxQuantity,
        image_url: nextImageUrl,
      };

      if (editingId) {
        const saved = await updateAddon(editingId, payload);
        setAddons((current) =>
          current.map((addon) =>
            addon.id === editingId
              ? {
                  ...addon,
                  ...payload,
                  currency: saved.currency,
                  image_url: nextImageUrl,
                }
              : addon
          )
        );

        const shouldDeletePrevious =
          isStoredMediaUrl(previousImageKey) &&
          toMediaKey(previousImageKey) !== toMediaKey(nextImageUrl);

        if (shouldDeletePrevious && previousImageKey) {
          await deleteImage(previousImageKey);
        }
      } else {
        const created = await createAddon(payload);
        setAddons((current) => [...current, created]);
      }

      setIsDialogOpen(false);
      handleResetDraft();
    } catch (saveError) {
      if (uploadedKey) {
        try {
          await deleteImage(uploadedKey);
        } catch (cleanupError) {
          console.error("Failed to clean up uploaded addon image:", cleanupError);
        }
      }
      setError(saveError instanceof Error ? saveError.message : "Save failed");
    } finally {
      setUploadState(null);
    }
  };

  const handleDelete = async (id: string) => {
    setIsDeletingId(id);
    setError(null);
    try {
      const result = await deleteAddon(id);
      if (result.mode === "soft") {
        setAddons((current) =>
          current.map((addon) =>
            addon.id === id ? { ...addon, is_enabled: false } : addon
          )
        );
      } else {
        setAddons((current) => current.filter((addon) => addon.id !== id));
      }
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "Delete failed"
      );
    } finally {
      setIsDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 text-black">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {addons.length === 0
            ? "No add-ons yet."
            : `${addons.length} add-on${addons.length === 1 ? "" : "s"}`}
        </p>
        <Button type="button" onClick={handleOpenCreate}>
          Add add-on
        </Button>
      </div>

      {error && !isDialogOpen ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      <ul className="space-y-3">
        {addons.map((addon) => {
          const thumbUrl = addon.image_url
            ? toMediaUrl(addon.image_url)
            : null;
          return (
            <li
              key={addon.id}
              className="flex items-start justify-between gap-4 border p-3"
            >
              <div className="flex min-w-0 items-start gap-3">
                {thumbUrl ? (
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden border bg-muted">
                    <Image
                      src={thumbUrl}
                      alt={addon.label}
                      fill
                      className="object-cover"
                      sizes="64px"
                    />
                  </div>
                ) : null}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{addon.label}</p>
                    <Badge
                      variant={addon.is_enabled ? "default" : "secondary"}
                      aria-label={
                        addon.is_enabled ? "Active add-on" : "Inactive add-on"
                      }
                    >
                      {addon.is_enabled ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <p className="text-sm tabular-nums">
                    {formatPrice(addon.currency, addon.price)}
                    {addon.max_quantity != null
                      ? ` · max ${addon.max_quantity}`
                      : ""}
                  </p>
                  {addon.description ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {addon.description}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleEdit(addon)}
                  aria-label={`Edit ${addon.label}`}
                >
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDeletingId === addon.id}
                  onClick={() => void handleDelete(addon.id)}
                  aria-label={`Delete ${addon.label}`}
                >
                  Delete
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseDialog();
            return;
          }
          setIsDialogOpen(true);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto text-black">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit add-on" : "Add add-on"}
            </DialogTitle>
            <DialogDescription>
              Optional items participants can add to their package.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="addon-label">Name</Label>
              <Input
                id="addon-label"
                value={draft.label}
                disabled={isBusy}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    label: event.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="addon-description">Description</Label>
              <Textarea
                id="addon-description"
                value={draft.description}
                disabled={isBusy}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor="addon-price">Price ({planCurrency})</Label>
              <Input
                id="addon-price"
                inputMode="decimal"
                placeholder="0.00"
                value={draft.priceInput}
                disabled={isBusy}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    priceInput: event.target.value,
                  }))
                }
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Charged in {planCurrency}, the same currency as the plans.
              </p>
            </div>
            <div>
              <Label htmlFor="addon-max-quantity">Max per participant</Label>
              <Input
                id="addon-max-quantity"
                inputMode="numeric"
                placeholder="No limit"
                value={draft.maxQuantityInput}
                disabled={isBusy}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    maxQuantityInput: event.target.value,
                  }))
                }
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Leave empty for no limit. This is the total quantity a
                participant can own.
              </p>
            </div>
            <div>
              <Label>Reference image</Label>
              <AdminImagePreview
                src={displayPreview || null}
                alt="Add-on reference"
                uploadState={uploadState}
                aspectClassName="h-40 w-full"
              />
              {pendingFile && !uploadState ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  New file selected — save to apply
                </p>
              ) : null}
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={
                    displayPreview
                      ? "Change reference image"
                      : "Upload reference image"
                  }
                >
                  {displayPreview ? "Change image" : "Upload image"}
                </Button>
                {displayPreview ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={handleClearImage}
                    aria-label="Remove reference image"
                  >
                    Remove image
                  </Button>
                ) : null}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                disabled={isBusy}
                onChange={handleImageChange}
              />
            </div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.is_enabled}
                disabled={isBusy}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    is_enabled: event.target.checked,
                  }))
                }
              />
              Active (visible to participants)
            </label>
            {error ? (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={handleCloseDialog}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSave()}
              >
                {editingId ? "Save add-on" : "Add add-on"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
