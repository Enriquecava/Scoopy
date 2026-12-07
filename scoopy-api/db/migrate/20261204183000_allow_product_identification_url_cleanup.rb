class AllowProductIdentificationUrlCleanup < ActiveRecord::Migration[8.1]
  def change
    change_column_null :product_identifications, :url, true
  end
end
