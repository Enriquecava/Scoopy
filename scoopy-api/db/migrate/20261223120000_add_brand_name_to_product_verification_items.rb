class AddBrandNameToProductVerificationItems < ActiveRecord::Migration[8.1]
  def change
    add_column :product_verification_items, :brand_name, :string
  end
end
