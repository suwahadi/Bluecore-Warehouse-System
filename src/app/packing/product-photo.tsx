import { productPhoto } from '@/domain/products/photos'

export function ProductPhoto({ ean13, name }: { ean13: string | null; name: string }) {
  return <img className="pk-product-photo" src={productPhoto(ean13)} alt={`Foto ${name}`} width={400} height={400} />
}
