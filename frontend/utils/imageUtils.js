export class ImageEditor {
  constructor(canvas, wrapper) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { willReadFrequently: true });
    this.wrapper = wrapper;
    this.original = null;
    this.rotation = 0;
    this.cropMode = false;
    this.dragStart = null;
    this.selection = null;
    this.selectionElement = this.wrapper.querySelector("#crop-selection");
    this.bindCropEvents();
  }

  async load(source) {
    const image = await sourceToImage(source);
    this.cropMode = false;
    this.canvas.classList.remove("is-cropping");
    this.wrapper.querySelector("#crop-help").hidden = true;
    this.cancelCrop();
    this.original = image;
    this.rotation = 0;
    this.renderImage(image);
  }

  renderImage(image) {
    // Retain receipt-sized characters while still bounding canvas memory on mobile devices.
    const maxDimension = 2600;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    this.canvas.width = Math.round((image.naturalWidth || image.width) * scale);
    this.canvas.height = Math.round((image.naturalHeight || image.height) * scale);
    this.ctx.drawImage(image, 0, 0, this.canvas.width, this.canvas.height);
  }

  rotate(direction) {
    const temp = document.createElement("canvas");
    temp.width = this.canvas.height;
    temp.height = this.canvas.width;
    const context = temp.getContext("2d");
    context.translate(temp.width / 2, temp.height / 2);
    context.rotate((direction * Math.PI) / 2);
    context.drawImage(this.canvas, -this.canvas.width / 2, -this.canvas.height / 2);
    this.canvas.width = temp.width;
    this.canvas.height = temp.height;
    this.ctx.drawImage(temp, 0, 0);
    this.rotation = (this.rotation + direction * 90 + 360) % 360;
  }

  applyFilter(type) {
    const image = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    const data = image.data;
    let changed = false;
    for (let index = 0; index < data.length; index += 4) {
      const luminance = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
      const value = type === "threshold" ? (luminance > 155 ? 255 : 0) : Math.round(luminance);
      if (data[index] !== value || data[index + 1] !== value || data[index + 2] !== value) changed = true;
      data[index] = data[index + 1] = data[index + 2] = value;
    }
    this.ctx.putImageData(image, 0, 0);
    return changed;
  }

  startCrop() {
    this.cropMode = !this.cropMode;
    this.canvas.classList.toggle("is-cropping", this.cropMode);
    this.wrapper.querySelector("#crop-help").hidden = !this.cropMode;
    if (!this.cropMode) this.cancelCrop();
    return this.cropMode;
  }

  applyCrop() {
    const { x, y, width, height } = this.selection || {};
    if (!width || !height || width < 10 || height < 10) return;
    const pixels = this.ctx.getImageData(x, y, width, height);
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.putImageData(pixels, 0, 0);
    this.selection = null;
    return true;
  }

  reset() {
    if (this.original) this.renderImage(this.original);
    this.cropMode = false;
    this.canvas.classList.remove("is-cropping");
    this.wrapper.querySelector("#crop-help").hidden = true;
    this.cancelCrop();
  }

  cancelCrop() {
    this.dragStart = null;
    this.selection = null;
    this.selectionElement.hidden = true;
  }

  position(event) {
    const rect = this.canvas.getBoundingClientRect();
    const clientX = Math.max(rect.left, Math.min(event.clientX, rect.right));
    const clientY = Math.max(rect.top, Math.min(event.clientY, rect.bottom));
    return {
      x: Math.round((clientX - rect.left) * (this.canvas.width / rect.width)),
      y: Math.round((clientY - rect.top) * (this.canvas.height / rect.height)),
      clientX,
      clientY,
    };
  }

  updateCropSelection(end) {
    const start = this.dragStart;
    this.selection = {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };

    const wrapperRect = this.wrapper.getBoundingClientRect();
    this.selectionElement.style.left = `${Math.min(start.clientX, end.clientX) - wrapperRect.left + this.wrapper.scrollLeft}px`;
    this.selectionElement.style.top = `${Math.min(start.clientY, end.clientY) - wrapperRect.top + this.wrapper.scrollTop}px`;
    this.selectionElement.style.width = `${Math.abs(end.clientX - start.clientX)}px`;
    this.selectionElement.style.height = `${Math.abs(end.clientY - start.clientY)}px`;
    this.selectionElement.hidden = false;
  }

  bindCropEvents() {
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!this.cropMode) return;
      event.preventDefault();
      this.dragStart = this.position(event);
      this.updateCropSelection(this.dragStart);
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.cropMode || !this.dragStart) return;
      this.updateCropSelection(this.position(event));
    });
    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.dragStart) return;
      this.updateCropSelection(this.position(event));
      const applied = this.selection.width >= 10 && this.selection.height >= 10 && this.applyCrop();
      this.dragStart = null;
      this.cropMode = false;
      this.canvas.classList.remove("is-cropping");
      this.wrapper.querySelector("#crop-help").hidden = true;
      this.selectionElement.hidden = true;
      this.canvas.dispatchEvent(new CustomEvent("imageeditor:cropcomplete", { detail: { applied: Boolean(applied) } }));
    });
    this.canvas.addEventListener("pointercancel", () => {
      this.cropMode = false;
      this.canvas.classList.remove("is-cropping");
      this.wrapper.querySelector("#crop-help").hidden = true;
      this.cancelCrop();
      this.canvas.dispatchEvent(new CustomEvent("imageeditor:cropcomplete", { detail: { applied: false } }));
    });
  }
}

function sourceToImage(source) {
  return new Promise((resolve, reject) => {
    if (source instanceof HTMLImageElement) return resolve(source);
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = typeof source === "string" ? source : URL.createObjectURL(source);
  });
}
