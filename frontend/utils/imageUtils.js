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
    this.bindCropEvents();
  }

  async load(source) {
    const image = await sourceToImage(source);
    this.original = image;
    this.rotation = 0;
    this.renderImage(image);
  }

  renderImage(image) {
    const maxDimension = 1800;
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
    for (let index = 0; index < data.length; index += 4) {
      const luminance = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
      const value = type === "threshold" ? (luminance > 155 ? 255 : 0) : luminance;
      data[index] = data[index + 1] = data[index + 2] = value;
    }
    this.ctx.putImageData(image, 0, 0);
  }

  startCrop() {
    this.cropMode = !this.cropMode;
    this.canvas.classList.toggle("is-cropping", this.cropMode);
    this.wrapper.querySelector("#crop-help").hidden = !this.cropMode;
    if (!this.cropMode && this.selection) this.applyCrop();
  }

  applyCrop() {
    const { x, y, width, height } = this.selection || {};
    if (!width || !height || width < 10 || height < 10) return;
    const pixels = this.ctx.getImageData(x, y, width, height);
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.putImageData(pixels, 0, 0);
    this.selection = null;
  }

  reset() {
    if (this.original) this.renderImage(this.original);
    this.cropMode = false;
    this.canvas.classList.remove("is-cropping");
    this.wrapper.querySelector("#crop-help").hidden = true;
  }

  bindCropEvents() {
    const point = (event) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: Math.round((event.clientX - rect.left) * (this.canvas.width / rect.width)),
        y: Math.round((event.clientY - rect.top) * (this.canvas.height / rect.height)),
      };
    };
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!this.cropMode) return;
      this.dragStart = point(event);
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.dragStart) return;
      const end = point(event);
      this.selection = {
        x: Math.max(0, Math.min(this.dragStart.x, end.x)),
        y: Math.max(0, Math.min(this.dragStart.y, end.y)),
        width: Math.abs(end.x - this.dragStart.x),
        height: Math.abs(end.y - this.dragStart.y),
      };
      this.dragStart = null;
      this.cropMode = false;
      this.canvas.classList.remove("is-cropping");
      this.wrapper.querySelector("#crop-help").hidden = true;
      this.applyCrop();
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
